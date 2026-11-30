import { CircleAlert, CircleCheck, CircleX, ShieldAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useReady } from '../../data/AppContext';
import { useLedgers, useMemberName } from '../../data/hooks';
import { alertKey, type AlertMatch, matchAlert, parseAlert } from '../../domain/alerts';
import { formatFull, formatShort } from '../../domain/dates';
import { naira } from '../../domain/money';
import { Sheet } from '../../ui/Sheet';

/**
 * Paste or share a credit alert (SMS, email or OPay notification) and the app
 * reads it, finds the remittance it belongs to and confirms it in one tap.
 */
export function AlertSheet({ initialText, onClose }: { initialText: string; onClose: () => void }) {
  const { snapshot, today, run, me } = useReady();
  const ledgers = useLedgers();
  const nameOf = useMemberName();
  const [text, setText] = useState(initialText);
  const alert = useMemo(() => (text.trim().length > 10 ? parseAlert(text) : null), [text]);
  const result = useMemo(() => (alert ? matchAlert(alert, snapshot, ledgers, today) : null), [alert, snapshot, ledgers, today]);
  const key = alert ? alertKey(alert) : null;

  const apply = async (m: AlertMatch) => {
    if (!alert?.amount) return;
    const ok = await run(async (b) => {
      if (m.payment) {
        await b.updatePayment(m.payment.id, { status: 'confirmed', reference: key });
      } else {
        await b.addPayment(
          {
            vehicleId: m.vehicleId,
            weekDue: m.weekDue,
            amount: alert.amount!,
            paidOn: alert.date ?? today,
            method: 'transfer',
            note: alert.sender ? `Bank alert from ${alert.sender}` : 'From a bank alert',
            receipt: null,
            status: 'confirmed',
            source: 'owner',
            reference: key,
          },
          me,
          snapshot.business.id,
        );
      }
    }, `${naira(alert.amount)} confirmed from the alert`);
    if (ok) onClose();
  };

  const best = result?.matches[0];
  const others = result?.matches.slice(1, 3) ?? [];

  return (
    <Sheet title="Check a credit alert" sub="Paste the SMS, email or OPay notification for the money you received." onClose={onClose}>
      <div className="field">
        <label htmlFor="alert-text">Credit alert</label>
        <textarea
          id="alert-text"
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'e.g. Amt: NGN60,000.00 CR\nDesc: TRF FROM MUSA ABUBAKAR/keke\nDate: 05/12/2026'}
          autoFocus={!initialText}
        />
        <span className="hint">On Android you can also open the SMS or notification, tap Share and choose Keke Ledger.</span>
      </div>

      {alert && (
        <>
          <section className="card">
            <div className="card-head">
              <h2>What the alert says</h2>
              <span className={`pill ${alert.isCredit ? 'paid' : 'missed'}`}>{alert.isCredit ? 'Credit' : 'Not a credit'}</span>
            </div>
            <dl className="details" style={{ margin: 0 }}>
              <div>
                <dt>Amount</dt>
                <dd>{alert.amount ? naira(alert.amount) : 'Not found'}</dd>
              </div>
              <div>
                <dt>From</dt>
                <dd>{alert.sender ?? 'Not found'}</dd>
              </div>
              <div>
                <dt>Description</dt>
                <dd>{alert.narration ?? '—'}</dd>
              </div>
              <div>
                <dt>Date</dt>
                <dd>{alert.date ? formatFull(alert.date) : '—'}</dd>
              </div>
              {alert.reference && (
                <div>
                  <dt>Reference</dt>
                  <dd className="mono">{alert.reference}</dd>
                </div>
              )}
            </dl>
          </section>

          <div className="notice warn">
            <ShieldAlert />
            <span>
              Text alerts can be faked. Confirm only if your balance in your bank or OPay app has gone up by {alert.amount ? naira(alert.amount) : 'this amount'}.
            </span>
          </div>

          {result?.alreadyUsed ? (
            <div className="notice bad">
              <CircleX />
              <span>
                This alert was already used to confirm {naira(result.alreadyUsed.amount)} for the week due {formatShort(result.alreadyUsed.weekDue)}.
              </span>
            </div>
          ) : !alert.isCredit ? null : best ? (
            <>
              <MatchCard m={best} best label={label(best, nameOf)} onApply={() => apply(best)} />
              {others.length > 0 && <div className="section-label">Other possible matches</div>}
              {others.map((m) => (
                <MatchCard key={`${m.vehicleId}-${m.weekDue}-${m.payment?.id ?? 'new'}`} m={m} label={label(m, nameOf)} onApply={() => apply(m)} />
              ))}
            </>
          ) : (
            <div className="notice">
              <CircleAlert />
              <span>
                No remittance matches this alert. If the manager sometimes sends from another account, add that name under{' '}
                <b>Settings → People who remit → Names he may send from</b>.
              </span>
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}

function label(m: AlertMatch, nameOf: (id: string | null) => string): string {
  if (m.payment) return `${nameOf(m.payment.recordedBy)}’s payment · week due ${formatShort(m.weekDue)}`;
  return `${m.vehicleName} · week due ${formatShort(m.weekDue)}`;
}

function MatchCard({ m, best, label, onApply }: { m: AlertMatch; best?: boolean; label: string; onApply: () => void }) {
  return (
    <section className={`match${best ? ' best' : ''}`}>
      <div className="card-head">
        <div className="grow">
          <div className="small muted">{best ? 'Best match' : 'Possible match'}</div>
          <b>{label}</b>
        </div>
        <span className="num" style={{ fontWeight: 700 }}>
          {naira(m.expected)}
        </span>
      </div>
      <ul className="checks">
        {m.checks.map((c) => (
          <li key={c.text} className={c.ok ? 'ok' : 'no'}>
            {c.ok ? <CircleCheck /> : <CircleAlert />}
            {c.text}
          </li>
        ))}
      </ul>
      <button className={`btn ${best ? 'btn-primary' : 'btn-soft'} btn-block`} onClick={onApply}>
        {m.payment ? 'Confirm this payment' : 'Record as received'}
      </button>
    </section>
  );
}
