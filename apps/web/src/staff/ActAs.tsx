import { useState } from 'react';
import { CheckCircle2, Presentation, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth } from '@/app/auth';
import { DEMO_ROLES, switchDemoRole } from '@/app/actAs';
import { api } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { Banner, Button, Card, ConfirmDialog, useToast } from '@/design/ui';
import { PageTitle } from './shell';

/** Super Admin: act as any role, e.g. to teach people how to use the portal. */
export function ActAs() {
  const { userId } = useAuth();
  const toast = useToast();
  const [samples, setSamples] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const start = async (role: string) => {
    setBusy(role); setError(null);
    try { await switchDemoRole(role, userId, { samples }); }    // reloads into the role
    catch (e) { setError(describeError(e)); setBusy(null); }
  };
  const clear = async () => {
    setBusy('clear');
    try { const n = await api.demoClear(); toast(n ? `${n} demonstration grievance${n === 1 ? '' : 's'} deleted` : 'There was no demonstration data'); setConfirmClear(false); }
    catch (e) { toast(describeError(e), 'warning'); }
    finally { setBusy(null); }
  };

  return (
    <div className="max-w-4xl">
      <PageTitle eyebrow="Super Administrator" title="Act as"
        subtitle="Use the portal as any kind of user, for example to teach people how to use it. Switch roles at any time from the bar at the bottom of the screen." />

      <Card className="mb-4 space-y-3 p-5">
        <p className="flex items-start gap-2 text-[15px] text-ink-700"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" aria-hidden />
          <span>It's a safe demonstration: you only see <b>demonstration grievances</b> (numbered DEMO-…), never real ones or real complainants' names.
          Anything you send, resolve or reply to stays in the demo, sends no emails and doesn't count in real reports.</span></p>
        <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" className="h-5 w-5 accent-brand-700" checked={samples} onChange={(e) => setSamples(e.target.checked)} />
          Add 8 sample grievances when I start, so lists and dashboards have something to show</label>
      </Card>

      {error && <div className="mb-4"><Banner tone="warning">{error}</Banner></div>}

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {DEMO_ROLES.map((r) => (
          <li key={r.value} className="flex flex-col rounded-2xl bg-surface p-5 shadow-card">
            <p className="font-extrabold">{r.label}</p>
            <p className="mt-1 flex-1 text-sm text-ink-500">{r.hint}</p>
            <Button className="mt-4" icon={Presentation} loading={busy === r.value} disabled={!!busy && busy !== r.value}
              onClick={() => start(r.value)} aria-label={`Act as ${r.label}`}>Act as</Button>
          </li>
        ))}
      </ul>

      <Card className="mt-5 flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
        <div className="flex-1">
          <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-5 w-5 text-success" aria-hidden />After a training</p>
          <p className="text-sm text-ink-500">Delete all demonstration grievances you created. Real grievances are never touched.</p>
        </div>
        <Button variant="secondary" icon={Trash2} onClick={() => setConfirmClear(true)}>Clear demo data</Button>
      </Card>
      <ConfirmDialog open={confirmClear} onClose={() => setConfirmClear(false)} title="Delete all demonstration grievances?"
        body="Every DEMO-… grievance you created is deleted. Real grievances are not affected." confirmLabel="Delete demo data" danger
        loading={busy === 'clear'} onConfirm={clear} />
    </div>
  );
}
