import { Check, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useReady } from '../data/AppContext';
import { useMemberName } from '../data/hooks';
import { formatShort } from '../domain/dates';
import type { VehicleLedger } from '../domain/ledger';
import { naira } from '../domain/money';
import type { Expense, ExpenseCategory, ISODate } from '../domain/types';
import { AmountInput } from '../ui/AmountInput';
import { CATEGORIES, CATEGORY_ORDER } from '../ui/bits';
import { useLock } from '../security/LockProvider';
import { ReceiptPicker } from '../ui/Receipt';
import { Sheet } from '../ui/Sheet';
import { DateChips } from './PaymentSheet';

/**
 * Add or edit an expense. The manager's go in as "waiting for approval" and can
 * be marked as paid from the week's money. The owner approves or rejects them.
 */
export function ExpenseSheet({
  ledgers,
  existing,
  onClose,
}: {
  ledgers: VehicleLedger[];
  existing?: Expense;
  onClose: () => void;
}) {
  const { me, today, snapshot, run, backend } = useReady();
  const { requirePin } = useLock();
  const nameOf = useMemberName();
  const isOwner = me.role === 'owner';
  const [vehicleId, setVehicleId] = useState(existing?.vehicleId ?? ledgers[0]?.vehicle.id ?? '');
  const ledger = ledgers.find((l) => l.vehicle.id === vehicleId) ?? ledgers[0];
  const focus = ledger?.focusWeek;
  const [category, setCategory] = useState<ExpenseCategory | null>(existing?.category ?? null);
  const [amount, setAmount] = useState<number | null>(existing?.amount ?? null);
  const [spentOn, setSpentOn] = useState<ISODate>(existing?.spentOn ?? today);
  const [fromWeek, setFromWeek] = useState<boolean>(existing ? Boolean(existing.deductedFromWeek) : !isOwner);
  const [note, setNote] = useState(existing?.note ?? '');
  const [receipt, setReceipt] = useState<string | null>(existing?.receipt ?? null);
  const [receiptHash, setReceiptHash] = useState<string | null>(existing?.receiptHash ?? null);
  const [error, setFieldError] = useState<{ field: 'category' | 'amount' | 'receipt'; msg: string } | null>(null);
  const setError = (msg: string, field: 'category' | 'amount' | 'receipt' = 'category') => setFieldError(msg ? { field, msg } : null);
  // Bring the message into view: the field may be scrolled away from the Save button.
  useEffect(() => {
    if (error) document.querySelector('.sheet .field-error')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [error]);
  const [saving, setSaving] = useState(false);

  const reviewing = isOwner && existing?.status === 'pending';
  const deductWeek = existing?.deductedFromWeek ?? focus?.due ?? null;

  const save = async (status?: Expense['status']) => {
    if (!category) return setError('Choose what the money was for.', 'category');
    if (!amount || amount <= 0) return setError('Enter how much was spent.', 'amount');
    if (!isOwner && !receipt) return setError('Add a photo of the receipt or the new part.', 'receipt');
    setSaving(true);
    const fields = {
      vehicleId,
      category,
      amount,
      spentOn,
      note: note.trim() || null,
      receipt,
      receiptHash,
      deductedFromWeek: fromWeek ? deductWeek : null,
    };
    const message =
      status === 'approved' ? 'Expense approved' : status === 'rejected' ? 'Expense rejected' : existing ? 'Expense updated' : isOwner ? 'Expense added' : 'Sent to your boss to approve';
    const ok = await run(async (b) => {
      if (existing) await b.updateExpense(existing.id, { ...fields, ...(status ? { status } : {}) });
      else await b.addExpense(fields, me, snapshot.business.id);
    }, message);
    setSaving(false);
    if (ok) onClose();
  };

  if (!ledger) return null;

  return (
    <Sheet
      title={existing ? (reviewing ? 'Approve this expense?' : 'Edit expense') : isOwner ? 'Add an expense' : 'Report money spent on the keke'}
      sub={
        reviewing
          ? `${nameOf(existing!.recordedBy)} reported this on ${formatShort(existing!.createdAt.slice(0, 10))}`
          : ledger.vehicle.name
      }
      onClose={onClose}
      actions={
        <>
          {reviewing ? (
            <div className="btn-row">
              <button className="btn btn-danger" onClick={() => save('rejected')} disabled={saving}>
                <X /> Reject
              </button>
              <button className="btn btn-good" onClick={() => save('approved')} disabled={saving}>
                <Check /> Approve
              </button>
            </div>
          ) : (
            <button className="btn btn-primary btn-block" style={{ minHeight: 56 }} onClick={() => save()} disabled={saving}>
              <Check /> {saving ? 'Saving…' : existing ? 'Save changes' : isOwner ? 'Save expense' : 'Send to my boss'}
            </button>
          )}
          {existing && isOwner && (
            <button
              className="btn btn-ghost btn-block"
              onClick={async () => {
                if (!(await requirePin('Enter your PIN to delete this expense'))) return;
                const ok = await run((b) => b.deleteExpense(existing.id), 'Expense deleted', () =>
                  backend.addExpense({ ...existing }, me, snapshot.business.id),
                );
                if (ok) onClose();
              }}
            >
              <Trash2 /> Delete
            </button>
          )}
        </>
      }
    >
      {isOwner && ledgers.length > 1 && (
        <div className="field">
          <span className="label">Which keke?</span>
          <div className="chips">
            {ledgers.map((l) => (
              <button key={l.vehicle.id} type="button" className="chip" aria-pressed={vehicleId === l.vehicle.id} onClick={() => setVehicleId(l.vehicle.id)}>
                {l.vehicle.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="field">
        <span className="label">What was it for?</span>
        <div className="tiles">
          {CATEGORY_ORDER.filter((c) => isOwner || c !== 'insurance').map((c) => {
            const { label, Icon } = CATEGORIES[c];
            return (
              <button
                type="button"
                key={c}
                className="tile"
                aria-pressed={category === c}
                onClick={() => {
                  setCategory(c);
                  setError('');
                }}
              >
                <Icon />
                {label}
              </button>
            );
          })}
        </div>
        {error?.field === 'category' && (
          <p className="field-error" role="alert">
            {error.msg}
          </p>
        )}
      </div>

      <AmountInput
        value={amount}
        onChange={(v) => {
          setAmount(v);
          setError('');
        }}
        label="How much?"
        error={error?.field === 'amount' ? error.msg : null}
      />

      <div className="field">
        <span className="label">When?</span>
        <DateChips value={spentOn} onChange={setSpentOn} today={today} />
      </div>

      {deductWeek && (
        <label className="toggle-row">
          <div className="grow">
            <b>{isOwner ? 'Taken from the weekly money' : 'I took it from this week’s money'}</b>
            <div className="small muted">
              {fromWeek && amount && focus
                ? `Counts towards the week due ${formatShort(deductWeek)}. ${isOwner ? '' : `You send ${naira(Math.max(0, focus.remaining - (existing ? 0 : amount)))} instead.`}`
                : 'Counts towards the weekly amount once approved'}
            </div>
          </div>
          <input type="checkbox" className="switch" checked={fromWeek} onChange={(e) => setFromWeek(e.target.checked)} />
        </label>
      )}

      <div className="field">
        <label htmlFor="exp-note">Details (optional)</label>
        <input
          id="exp-note"
          className="input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Changed rear tyre"
          maxLength={280}
        />
      </div>

      <ReceiptPicker
        businessId={snapshot.business.id}
        value={receipt}
        onChange={(r, h) => {
          const used = h ? snapshot.expenses.find((x) => x.receiptHash === h && x.id !== existing?.id) : null;
          if (used) {
            setError('This photo was already used for another expense. Add the receipt for this one.', 'receipt');
            return;
          }
          setReceipt(r);
          setReceiptHash(h);
          setError('');
        }}
        label={isOwner ? 'Receipt' : 'Receipt or photo of the new part'}
        required={!isOwner}
        error={error?.field === 'receipt' ? error.msg : null}
      />
    </Sheet>
  );
}
