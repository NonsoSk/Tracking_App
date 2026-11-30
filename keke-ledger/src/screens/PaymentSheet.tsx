import { Check, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useReady } from '../data/AppContext';
import { addDays, formatShort } from '../domain/dates';
import { payableWeeks, type VehicleLedger, type Week } from '../domain/ledger';
import { naira } from '../domain/money';
import type { ISODate, Payment, PaymentMethod } from '../domain/types';
import { AmountInput } from '../ui/AmountInput';
import { useLock } from '../security/LockProvider';
import { ReceiptPicker } from '../ui/Receipt';
import { Sheet } from '../ui/Sheet';

const METHODS: { id: PaymentMethod; label: string }[] = [
  { id: 'opay', label: 'OPay' },
  { id: 'transfer', label: 'Bank transfer' },
  { id: 'cash', label: 'Cash' },
  { id: 'other', label: 'Other' },
];

function weekLabel(w: Week, focus: Week | null) {
  const tag = w === focus || w.due === focus?.due ? ' · this week' : w.overdue ? ' · overdue' : w.status === 'upcoming' ? ' · next week' : '';
  return `${formatShort(w.due)}${tag}`;
}

export function DateChips({ value, onChange, today }: { value: ISODate; onChange: (d: ISODate) => void; today: ISODate }) {
  const yesterday = addDays(today, -1);
  const custom = value !== today && value !== yesterday;
  return (
    <div className="chips">
      <button type="button" className="chip" aria-pressed={value === today} onClick={() => onChange(today)}>
        Today
      </button>
      <button type="button" className="chip" aria-pressed={value === yesterday} onClick={() => onChange(yesterday)}>
        Yesterday
      </button>
      <input
        type="date"
        className="chip"
        aria-label="Pick a date"
        aria-pressed={custom}
        value={value}
        max={addDays(today, 7)}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        style={custom ? { background: 'var(--ink)', color: 'var(--bg)', borderColor: 'var(--ink)' } : undefined}
      />
    </div>
  );
}

/**
 * Record a payment. The manager uses it for "I sent a different amount";
 * the owner for cash, corrections, or a payment the manager didn't log.
 */
export function PaymentSheet({
  ledger,
  existing,
  week,
  onClose,
  onSaved,
}: {
  ledger: VehicleLedger;
  existing?: Payment;
  week?: Week;
  onClose: () => void;
  onSaved?: (p: Payment | null, amount: number) => void;
}) {
  const { me, today, snapshot, run, backend } = useReady();
  const { requirePin } = useLock();
  const isOwner = me.role === 'owner';
  const options = useMemo(() => {
    const payable = payableWeeks(ledger, today);
    if (!isOwner) return payable;
    // The owner can file against any week.
    const all = [...ledger.weeks].reverse();
    for (const p of payable) if (!all.some((w) => w.due === p.due)) all.unshift(p);
    return all;
  }, [ledger, today, isOwner]);

  const initialWeek = existing?.weekDue ?? week?.due ?? options[0]?.due ?? ledger.nextDue;
  const [weekDue, setWeekDue] = useState<ISODate>(initialWeek);
  const chosen = options.find((w) => w.due === weekDue);
  const [amount, setAmount] = useState<number | null>(existing?.amount ?? (chosen?.remaining || chosen?.expected || null));
  const [paidOn, setPaidOn] = useState<ISODate>(existing?.paidOn ?? today);
  const [method, setMethod] = useState<PaymentMethod>(existing?.method ?? 'opay');
  const [note, setNote] = useState(existing?.note ?? '');
  const [receipt, setReceipt] = useState<string | null>(existing?.receipt ?? null);
  const [error, setError] = useState('');
  // Bring the message into view: the field may be scrolled away from the Save button.
  useEffect(() => {
    if (error) document.querySelector('.sheet .field-error')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [error]);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!amount || amount <= 0) {
      setError('Enter how much was sent.');
      return;
    }
    setSaving(true);
    let saved: Payment | null = null;
    const ok = await run(async (b) => {
      if (existing) {
        await b.updatePayment(existing.id, { amount, weekDue, paidOn, method, note: note.trim() || null, receipt });
      } else {
        saved = await b.addPayment(
          { vehicleId: ledger.vehicle.id, weekDue, amount, paidOn, method, note: note.trim() || null, receipt },
          me,
          snapshot.business.id,
        );
      }
    }, isOwner ? (existing ? 'Payment updated' : `${naira(amount)} recorded`) : undefined);
    setSaving(false);
    if (ok) {
      onSaved?.(saved, amount);
      onClose();
    }
  };

  return (
    <Sheet
      title={existing ? 'Edit payment' : isOwner ? 'Record a payment' : 'How much did you send?'}
      sub={ledger.vehicle.name + (ledger.vehicle.plate ? ` · ${ledger.vehicle.plate}` : '')}
      onClose={onClose}
      actions={
        <>
          <button className="btn btn-primary btn-block" style={{ minHeight: 56 }} onClick={save} disabled={saving}>
            <Check />
            {saving ? 'Saving…' : isOwner ? 'Save payment' : `I have sent ${amount ? naira(amount) : 'it'}`}
          </button>
          {existing && isOwner && (
            <button
              className="btn btn-danger btn-block"
              onClick={async () => {
                if (!(await requirePin('Enter your PIN to delete this payment'))) return;
                const ok = await run((b) => b.deletePayment(existing.id), 'Payment deleted', () =>
                  backend.addPayment({ ...existing }, me, snapshot.business.id),
                );
                if (ok) onClose();
              }}
            >
              <Trash2 /> Delete this payment
            </button>
          )}
        </>
      }
    >
      <AmountInput
        value={amount}
        onChange={(v) => {
          setAmount(v);
          setError('');
        }}
        quick={[chosen?.remaining ?? 0, chosen?.expected ?? 0, Math.round((chosen?.expected ?? 0) / 2)]}
        error={error || null}
      />

      <div className="field">
        <span className="label">Which week is it for?</span>
        {isOwner ? (
          <select className="input" value={weekDue} onChange={(e) => setWeekDue(e.target.value)} aria-label="Week">
            {options.map((w) => (
              <option key={w.due} value={w.due}>
                {weekLabel(w, ledger.focusWeek)} — {w.status === 'paid' ? 'paid' : `${naira(w.remaining)} left`}
              </option>
            ))}
          </select>
        ) : (
          <div className="chips">
            {options.map((w) => (
              <button
                type="button"
                key={w.due}
                className="chip"
                aria-pressed={weekDue === w.due}
                onClick={() => {
                  setWeekDue(w.due);
                  setAmount(w.remaining || w.expected);
                }}
              >
                {weekLabel(w, ledger.focusWeek)}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="field">
        <span className="label">{isOwner ? 'Date received' : 'When did you send it?'}</span>
        <DateChips value={paidOn} onChange={setPaidOn} today={today} />
      </div>

      {isOwner && (
        <div className="field">
          <span className="label">Paid by</span>
          <div className="chips">
            {METHODS.map((m) => (
              <button type="button" key={m.id} className="chip" aria-pressed={method === m.id} onClick={() => setMethod(m.id)}>
                {m.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="field">
        <label htmlFor="pay-note">Note (optional)</label>
        <input
          id="pay-note"
          className="input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={isOwner ? 'e.g. Paid in cash at the park' : 'e.g. Balance from last week'}
          maxLength={280}
        />
      </div>

      <ReceiptPicker businessId={snapshot.business.id} value={receipt} onChange={(r) => setReceipt(r)} label="Receipt" />
    </Sheet>
  );
}
