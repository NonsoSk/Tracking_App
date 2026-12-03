// Sends queued notification deliveries:
//   * WhatsApp via Meta Cloud API (when WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID are set);
//   * email to officers via Brevo (BREVO_API_KEY) or Resend (RESEND_API_KEY), from EMAIL_FROM.
// Invoke every minute (pg_cron + pg_net; see supabase/setup/schedule-notifications.sql).
// Dashboard deploy: paste supabase/setup/notify-dispatch.single-file.ts (scripts/dev/bundle-notify-dispatch.sh).
// with header  x-dispatch-secret: $DISPATCH_SECRET.
// A WhatsApp message is marked 'sent' when Meta accepts it; 'delivered'/'read' only
// arrive later through whatsapp-webhook. An email is 'sent' when the provider accepts it.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { GRAPH_VERSION, buildTemplateMessage, interpretSendResponse, type Delivery } from '../_shared/whatsapp.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const env = (k: string) => Deno.env.get(k)?.trim() || '';

type Outcome = { ok: boolean; messageId?: string | null; error?: string; permanent?: boolean };

async function report(id: number, o: Outcome) {
  await admin.rpc('report_notification_delivery', {
    p_id: id, p_ok: o.ok, p_provider_message_id: o.messageId ?? null, p_error: o.error ?? null, p_permanent: o.permanent ?? false,
  });
}

// ---------------------------------------------------------------- WhatsApp
async function sendWhatsApp() {
  const token = env('WHATSAPP_TOKEN');
  const phoneId = env('WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneId) return { skipped: 'whatsapp not configured' };

  const { data, error } = await admin.rpc('claim_notification_deliveries', { p_channel: 'whatsapp', p_limit: 25 });
  if (error) return { error: error.message };
  const results = { sent: 0, failed: 0 };
  for (const d of (data ?? []) as Delivery[]) {
    let outcome: Outcome;
    try {
      const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(buildTemplateMessage(d, env('WHATSAPP_TEMPLATE_LANG') || 'en')),
      });
      outcome = interpretSendResponse(res.status, await res.json().catch(() => ({})));
    } catch (e) {
      outcome = { ok: false, error: `network: ${(e as Error).message}`, permanent: false };   // retried with back-off
    }
    await report(d.id, outcome);
    outcome.ok ? results.sent++ : results.failed++;
  }
  return results;
}

// ---------------------------------------------------------------- Email
type EmailDelivery = { id: number; recipient: string; created_at: string;
  template_params: { subject?: string; title?: string; body?: string; name?: string | null; link?: string | null } | null };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function buildEmail(d: EmailDelivery) {
  const p = d.template_params ?? {};
  const first = (p.name ?? '').trim().split(/\s+/)[0] || 'there';
  const subject = p.subject || p.title || 'Indorama Grievance Portal';
  const text = [`Hello ${first},`, '', p.body ?? '', '', p.link ? `Open it in the portal: ${p.link}` : 'Open the Indorama Grievance Portal to see it.',
    '', 'Please act on it within 3 working days.', '', 'Indorama Grievance Portal · Community Relations'].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#F2F4F8;font-family:Arial,Helvetica,sans-serif;color:#1A1F36">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px">
<tr><td style="background:#0033A1;color:#ffffff;border-radius:16px 16px 0 0;padding:18px 24px;font-size:16px;font-weight:bold">Indorama Grievance Portal</td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 12px">Hello ${esc(first)},</p>
<p style="margin:0 0 6px;font-size:18px;font-weight:bold">${esc(p.title ?? subject)}</p>
<p style="margin:0 0 20px;color:#3C4462">${esc(p.body ?? '')}</p>
${p.link ? `<p style="margin:0 0 20px"><a href="${esc(p.link)}" style="display:inline-block;background:#0033A1;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:999px">Open the grievance</a></p>` : ''}
<p style="margin:0;color:#6B7390;font-size:13px">Please act on it within 3 working days. You get this email because you are in charge of this community.</p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html };
}

function sender(): { name: string; email: string } | null {
  const from = env('EMAIL_FROM');                         // "Indorama Grievance Portal <grievance@company.com>" or just the address
  const m = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  const email = (m ? m[2] : from).trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return null;
  return { name: (m?.[1] || 'Indorama Grievance Portal').replace(/^"|"$/g, ''), email };
}

async function sendOneEmail(provider: 'brevo' | 'resend', from: { name: string; email: string }, d: EmailDelivery): Promise<Outcome> {
  const { subject, text, html } = buildEmail(d);
  try {
    const res = provider === 'brevo'
      ? await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: { 'api-key': env('BREVO_API_KEY'), 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ sender: from, to: [{ email: d.recipient }], subject, htmlContent: html, textContent: text }),
        })
      : await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: `${from.name} <${from.email}>`, to: [d.recipient], subject, html, text }),
        });
    const body = await res.json().catch(() => ({})) as Record<string, unknown>;
    if (res.ok) return { ok: true, messageId: String(body.messageId ?? body.id ?? '') || null };
    // 4xx (bad address, unverified sender, wrong key) won't fix itself; 429/5xx are retried.
    const permanent = res.status >= 400 && res.status < 500 && res.status !== 429;
    return { ok: false, error: `${provider} ${res.status}: ${String(body.message ?? body.name ?? 'error').slice(0, 300)}`, permanent };
  } catch (e) {
    return { ok: false, error: `network: ${(e as Error).message}`, permanent: false };
  }
}

async function sendEmails() {
  const provider = env('BREVO_API_KEY') ? 'brevo' : env('RESEND_API_KEY') ? 'resend' : null;
  if (!provider) return { skipped: 'email not configured' };
  const from = sender();
  if (!from) return { skipped: 'EMAIL_FROM missing or not an email address' };

  const { data, error } = await admin.rpc('claim_notification_deliveries', { p_channel: 'email', p_limit: 25 });
  if (error) return { error: error.message };
  const results = { sent: 0, failed: 0, expired: 0 };
  for (const d of (data ?? []) as EmailDelivery[]) {
    // Alerts that waited more than 2 days (e.g. before email was set up) are no longer useful.
    if (Date.now() - new Date(d.created_at).getTime() > 48 * 3600_000) {
      await report(d.id, { ok: false, error: 'expired: older than 48 hours', permanent: true });
      results.expired++;
      continue;
    }
    const outcome = await sendOneEmail(provider, from, d);
    await report(d.id, outcome);
    outcome.ok ? results.sent++ : results.failed++;
  }
  return results;
}

Deno.serve(async (req) => {
  if (!env('DISPATCH_SECRET') || req.headers.get('x-dispatch-secret') !== env('DISPATCH_SECRET')) return new Response('forbidden', { status: 403 });
  const [whatsapp, email] = await Promise.all([sendWhatsApp(), sendEmails()]);
  return Response.json({ whatsapp, email });
});
