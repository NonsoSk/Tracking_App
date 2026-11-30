import { Ban, Check, CircleCheck, CircleX, History, TriangleAlert, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { friendlyError, useReady } from '../../data/AppContext';
import { useLedgers } from '../../data/hooks';
import { formatMonthYear, formatShort } from '../../domain/dates';
import { catchUpWeeks } from '../../domain/ledger';
import { naira } from '../../domain/money';
import type { NewPayment } from '../../domain/types';
import { AmountInput } from '../../ui/AmountInput';
import { Empty } from '../../ui/bits';

type Choice = 'paid' | 'part' | 'none' | 'excused';

const CHOICES: { id: Choice; label: string; Icon: typeof Check }[] = [
  { id: 'paid', label: 'Paid', Icon: CircleCheck },
  { id: 'part', label: 'Part', Icon: TriangleAlert },
  { id: 'none', label: 'Not paid', Icon: CircleX },
  { id: 'excused', label: 'Excused', Icon: Ban },
];

/**
 * For owners who ran the business before using the app: fill in every past
 * week in one go. No receipts needed for these. Everything is marked "Paid"
 * to start with, so most people only change the few weeks that weren't.
 */
export function CatchUp({ onClose, welcome }: { onClose: () => void; welcome?: boolean }) {
  const { snapshot, me, backend, reload, toast } = useReady();
  const ledgers = useLedgers();
  const [vehicleId, setVehicleId] = useState(
    () => (ledgers.find((l) => catchUpWeeks(l).length > 0) ?? ledgers[0])?.vehicle.id ?? '',
  );
  const ledger = ledgers.find((l) => l.vehicle.id === vehicleId);
  const weeks = useMemo(() => (ledger ? catchUpWeeks(ledger) : []), [ledger]);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [parts, setParts] = useState<Record<string, number | null>>({});
  const [spent, setSpent] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setChoices({});
    setParts({});
  }, [vehicleId]);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const choiceOf = (due: string) => choices[due] ?? 'paid';
  const amountOf = (due: string, expected: number) => {
    const c = choiceOf(due);
    return c === 'paid' ? expected : c === 'part' ? (parts[due] ?? 0) : 0;
  };
  const received = weeks.reduce((s, w) => s + amountOf(w.due, w.expected), 0);
  const counts = weeks.reduce<Record<Choice, number>>(
    (c, w) => ({ ...c, [choiceOf(w.due)]: c[choiceOf(w.due)] + 1 }),
    { paid: 0, part: 0, none: 0, excused: 0 },
  );
  const groups = new Map<string, typeof weeks>();
  for (const w of weeks) groups.set(w.due.slice(0, 7), [...(groups.get(w.due.slice(0, 7)) ?? []), w]);

  const setAll = (c: Choice) => setChoices(Object.fromEntries(weeks.map((w) => [w.due, c])));

  const save = async () => {
    if (!ledger) return;
    const missingPart = weeks.find((w) => choiceOf(w.due) === 'part' && !parts[w.due]);
    if (missingPart) return setError(`Enter how much came in for ${formatShort(missingPart.due)}.`);
    setSaving(true);
    setError('');
    try {
      const payments: NewPayment[] = weeks
        .filter((w) => amountOf(w.due, w.expected) > 0)
        .map((w) => ({
          vehicleId,
          weekDue: w.due,
          amount: amountOf(w.due, w.expected),
          paidOn: w.due,
          method: 'opay',
          note: 'Past record',
          receipt: null,
          status: 'confirmed',
          source: 'owner',
        }));
      if (payments.length) await backend.addPayments(payments, me, snapshot.business.id);
      for (const w of weeks.filter((x) => choiceOf(x.due) === 'excused')) {
        await backend.setWaiver(snapshot.business.id, vehicleId, w.due, 'Past record');
      }
      if (spent && spent > 0) {
        await backend.addExpense(
          {
            vehicleId,
            category: 'other',
            amount: spent,
            spentOn: weeks[weeks.length - 1]?.due ?? ledger.vehicle.firstDueDate,
            note: 'Spending before using the app',
            receipt: null,
            deductedFromWeek: null,
          },
          me,
          snapshot.business.id,
        );
      }
      await reload();
      toast(`${weeks.length} past week${weeks.length === 1 ? '' : 's'} saved`);
      onClose();
    } catch (e) {
      setError(friendlyError(e));
      setSaving(false);
    }
  };

  return (
    <div className="flow" role="dialog" aria-modal="true" aria-label="Add past weeks">
      <header className="flow-head">
        <button className="icon-btn" onClick={onClose} aria-label={welcome ? 'Skip for now' : 'Close'}>
          <X />
        </button>
        <div className="grow">
          <div className="eyebrow">{welcome ? 'One last thing' : 'Past records'}</div>
          <h1>What happened before today?</h1>
        </div>
      </header>

      <div className="flow-body">
        <p className="muted">
          Fill in the weeks before you started using the app. Every week starts as <b>Paid</b>; change only the ones that weren’t. No receipts needed for
          these.
        </p>

        {ledgers.length > 1 && (
          <div className="chips">
            {ledgers.map((l) => (
              <button key={l.vehicle.id} className="chip" aria-pressed={vehicleId === l.vehicle.id} onClick={() => setVehicleId(l.vehicle.id)}>
                {l.vehicle.name} · {catchUpWeeks(l).length}
              </button>
            ))}
          </div>
        )}

        {weeks.length === 0 ? (
          <div className="card">
            <Empty icon={<History />}>
              Every past week already has a record. If the keke started earlier, change its first payment day in Settings, then come back here.
            </Empty>
          </div>
        ) : (
          <>
            <div className="btn-row" style={{ alignItems: 'center' }}>
              <span className="small muted" style={{ flex: '0 0 auto' }}>
                Set all {weeks.length} weeks to:
              </span>
              <button className="btn btn-sm btn-soft" style={{ flex: '0 0 auto' }} onClick={() => setAll('paid')}>
                Paid
              </button>
              <button className="btn btn-sm btn-soft" style={{ flex: '0 0 auto' }} onClick={() => setAll('none')}>
                Not paid
              </button>
            </div>

            {[...groups.entries()].map(([month, ws]) => (
              <section key={month} className="card">
                <div className="card-head">
                  <h2>{formatMonthYear(`${month}-01`)}</h2>
                </div>
                <div className="list">
                  {ws.map((w) => {
                    const c = choiceOf(w.due);
                    return (
                      <div key={w.due} className="cu-row">
                        <div className="cu-date">
                          <b>{formatShort(w.due)}</b>
                          <span className="small muted">
                            week {w.number} · {naira(w.expected)}
                          </span>
                        </div>
                        <div className="seg" role="radiogroup" aria-label={`Week due ${formatShort(w.due)}`}>
                          {CHOICES.map(({ id, label, Icon }) => (
                            <button
                              key={id}
                              type="button"
                              role="radio"
                              aria-checked={c === id}
                              className={`seg-${id}`}
                              onClick={() => setChoices((s) => ({ ...s, [w.due]: id }))}
                            >
                              <Icon size={16} />
                              {label}
                            </button>
                          ))}
                        </div>
                        {c === 'part' && (
                          <div className="cu-part">
                            <AmountInput
                              label={`How much came in for ${formatShort(w.due)}?`}
                              value={parts[w.due] ?? null}
                              onChange={(v) => setParts((s) => ({ ...s, [w.due]: v }))}
                              quick={[Math.round(w.expected / 2)]}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

            <section className="card">
              <div className="card-head">
                <h2>Money spent on the keke so far</h2>
              </div>
              <AmountInput label="One total is fine (optional)" value={spent} onChange={setSpent} />
              <span className="small muted">Repairs, tyres, papers and the like, before today. You can add details later in Spending.</span>
            </section>
          </>
        )}
        {error && <p className="form-error">{error}</p>}
      </div>

      <footer className="flow-foot">
        {weeks.length > 0 && (
          <p className="small muted" style={{ textAlign: 'center' }}>
            {naira(received)} received · {counts.paid} paid
            {counts.part ? ` · ${counts.part} part` : ''}
            {counts.none ? ` · ${counts.none} not paid` : ''}
            {counts.excused ? ` · ${counts.excused} excused` : ''}
          </p>
        )}
        {weeks.length > 0 ? (
          <button className="btn btn-primary btn-block flow-cta" onClick={save} disabled={saving}>
            <Check /> {saving ? 'Saving…' : `Save ${weeks.length} week${weeks.length === 1 ? '' : 's'}`}
          </button>
        ) : (
          <button className="btn btn-dark btn-block flow-cta" onClick={onClose}>
            Close
          </button>
        )}
        {welcome && weeks.length > 0 && (
          <button className="btn btn-ghost btn-block" onClick={onClose}>
            Skip, I’ll do it later
          </button>
        )}
      </footer>
    </div>
  );
}
