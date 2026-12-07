// act-as: lets the Super Admin see the app exactly as another person does
// (a community member, officer, supervisor, CR staff, viewer or data entry
// officer), VIEW-ONLY.
//
// 1. can_act_as (run with the caller's own login) checks the caller is a Super
//    Admin and the person may be acted as; it returns their login address.
// 2. With the service role, a sign-in link is made for that person (nothing is
//    emailed) and exchanged here for a session.
// 3. The session is recorded (act_as_record) BEFORE it is handed over: from then
//    on the database treats it as view-only for good, and it is in the audit log.
//
// Deploy: Supabase → Edge Functions → Deploy a new function → Via editor, name it
// exactly  act-as , paste this file, Deploy; then in its Details switch OFF
// "Verify JWT" (the caller is checked here instead). No extra secrets needed.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const env = (k: string) => Deno.env.get(k)?.trim() || '';
const KNOWN = ['act_as_not_allowed', 'act_as_super_admin', 'act_as_no_login', 'account_disabled', 'not_found', 'not_signed_in'];

function sessionIdOf(accessToken: string): string | null {
  try {
    const part = accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(part + '='.repeat((4 - (part.length % 4)) % 4)));
    return typeof claims.session_id === 'string' ? claims.session_id : null;
  } catch { return null; }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const url = env('SUPABASE_URL');
  const anonKey = env('SUPABASE_ANON_KEY');
  const authHeader = req.headers.get('Authorization') ?? '';
  const caller = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
  const { data: me } = await caller.auth.getUser(authHeader.replace(/^Bearer\s+/i, ''));
  if (!me?.user) return json({ error: 'not_signed_in' }, 401);

  const body = await req.json().catch(() => ({}));
  const target = typeof body.target === 'string' ? body.target : '';
  const { data: t, error: checkError } = await caller.rpc('can_act_as', { p_target: target });
  if (checkError) {
    const key = KNOWN.find((k) => checkError.message.includes(k)) ?? 'act_as_failed';
    return json({ error: key }, key === 'act_as_failed' ? 500 : 403);
  }
  const person = t as { email: string; full_name: string; roles: string[] };

  const admin = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email: person.email });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) { console.error('generateLink', linkError?.message); return json({ error: 'act_as_failed' }, 500); }

  const exchange = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let { data: v, error: verifyError } = await exchange.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
  if (verifyError || !v?.session) ({ data: v, error: verifyError } = await exchange.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' }));
  const session = v?.session;
  if (verifyError || !session) { console.error('verifyOtp', verifyError?.message); return json({ error: 'act_as_failed' }, 500); }

  // Record it as view-only before handing it over; if that fails, close the session.
  const sid = sessionIdOf(session.access_token);
  const { error: recordError } = sid
    ? await admin.rpc('act_as_record', { p_session: sid, p_admin: me.user.id, p_target: target })
    : { error: { message: 'no session id in token' } };
  if (recordError) {
    console.error('act_as_record', recordError.message);
    await admin.auth.admin.signOut(session.access_token, 'local').catch(() => {});
    return json({ error: 'act_as_failed' }, 500);
  }

  return json({ access_token: session.access_token, refresh_token: session.refresh_token, full_name: person.full_name, roles: person.roles });
});
