import { Ban, Check, Pencil, Plus, Receipt, Undo2, X } from 'lucide-react';
import { useState } from 'react';
import { useReady } from '../../data/AppContext';
import { useMemberName } from '../../data/hooks';
import { addDays, formatDayMonth, formatShort } from '../../domain/dates';
import type { VehicleLedger, Week } from '../../domain/ledger';
import { naira } from '../../domain/money';
import type { Expense, Payment } from '../../domain/types';
import { CATEGORIES, Money, StatusPill } from '../../ui/bits';
import { ReceiptImage } from '../../ui/Receipt';
import { Sheet } from '../../ui/Sheet';
import { ExpenseSheet } from '../ExpenseSheet';
import { PaymentSheet } from '../PaymentSheet';

/** Everything about one week: what came in, what to confirm, and excusing it. */
export function WeekSheet({ ledger, week: initial, onClose }: { ledger: VehicleLedger; week: Week; onClose: () => void }) {
  const { run, snapshot, backend } = useReady();
  const nameOf = useMemberName();
  // Re-read the week from fresh data after each change.
  const week = ledger.weeks.find((w) => w.due === initial.due) ?? initial;
  const [editing, setEditing] = useState<Payment | 'new' | null>(null);
  const [expense, setExpense] = useState<Expense | null>(null);
  const [excusing, setExcusing] = useState(false);
  const [reason, setReason] = useState('');
  const [showReceipt, setShowReceipt] = useState<string | null>(null);
  const v = ledger.vehicle;

  const confirm = (p: Payment) =>
    run((b) => b.updatePayment(p.id, { status: 'confirmed' }), `${naira(p.amount)} confirmed`, () =>
      backend.updatePayment(p.id, { status: 'pending' }),
    );
  const reject = (p: Payment) =>
    run((b) => b.updatePayment(p.id, { status: 'rejected' }), 'Marked as not received', () =>
      backend.updatePayment(p.id, { status: 'pending' }),
    );

  return (
    <>
      <Sheet
        title={`Week ${week.number}`}
        sub={`${formatDayMonth(week.start)} – ${formatShort(week.due)} · ${v.name}`}
        onClose={onClose}
        actions={
          <div className="btn-row">
            <button className="btn btn-soft" onClick={() => setEditing('new')}>
              <Plus /> Record payment
            </button>
            {week.waived ? (
              <button className="btn btn-soft" onClick={() => run((b) => b.setWaiver(snapshot.business.id, v.id, week.due, null), 'Week is due again')}>
                <Undo2 /> Remove excuse
              </button>
            ) : (
              <button className="btn btn-soft" onClick={() => setExcusing(true)}>
                <Ban /> Excuse week
              </button>
            )}
          </div>
        }
      >
        <div className="card flat">
          <div className="card-head">
            <StatusPill status={week.status} late={week.late} />
            <span className="small muted">
              Due {formatShort(week.due)}
              {v.graceDays ? `, late after ${formatShort(addDays(week.due, v.graceDays))}` : ''}
            </span>
          </div>
          <div className="payback">
            <div className="text">
              <span className="big">
                <Money value={week.covered} /> <span className="muted small">of {naira(week.expected)}</span>
              </span>
              {week.pending + week.deductedPending > 0 && (
                <span className="small" style={{ color: 'var(--wait)' }}>
                  {naira(week.pending + week.deductedPending)} waiting for you to confirm
                </span>
              )}
              {week.waived && <span className="small muted">Excused{week.waiverReason ? `: ${week.waiverReason}` : ''}</span>}
            </div>
          </div>
          <div className="bar">
            <i className="fill-good" style={{ width: `${Math.min(100, (week.covered / Math.max(1, week.expected)) * 100)}%` }} />
            <i
              className="fill-wait"
              style={{ width: `${Math.min(100, ((week.pending + week.deductedPending) / Math.max(1, week.expected)) * 100)}%` }}
            />
          </div>
        </div>

        <div className="section-label">Payments</div>
        <div className="list">
          {week.payments.length === 0 && <p className="muted small">Nothing recorded for this week.</p>}
          {week.payments.map((p) => (
            <div key={p.id} className="list-item" style={{ flexWrap: 'wrap' }}>
              <div className={`icon-badge ${p.status === 'confirmed' ? 'good' : 'wait'}`}>{p.status === 'confirmed' ? <Check /> : <Receipt />}</div>
              <div className="grow">
                <div className="title">
                  <Money value={p.amount} /> {p.method === 'cash' ? 'cash' : p.method === 'opay' ? 'to OPay' : ''}
                </div>
                <div className="sub">
                  {p.status === 'confirmed' ? 'Confirmed' : `${nameOf(p.recordedBy)} says sent`} · {formatShort(p.paidOn)}
                  {p.note ? ` · ${p.note}` : ''}
                </div>
              </div>
              <button className="icon-btn" aria-label="Edit payment" onClick={() => setEditing(p)}>
                <Pencil size={18} />
              </button>
              {p.receipt && (
                <button className="link-btn small" onClick={() => setShowReceipt(showReceipt === p.receipt ? null : p.receipt)}>
                  {showReceipt === p.receipt ? 'Hide receipt' : 'See receipt'}
                </button>
              )}
              {showReceipt === p.receipt && p.receipt && <ReceiptImage refValue={p.receipt} />}
              {p.status === 'pending' && (
                <div className="btn-row" style={{ width: '100%' }}>
                  <button className="btn btn-sm btn-danger" onClick={() => reject(p)}>
                    <X /> Not received
                  </button>
                  <button className="btn btn-sm btn-good" onClick={() => confirm(p)}>
                    <Check /> Confirm
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {week.deductions.length > 0 && (
          <>
            <div className="section-label">Spent from this week’s money</div>
            <div className="list">
              {week.deductions.map((e) => {
                const { Icon, label } = CATEGORIES[e.category];
                return (
                  <button key={e.id} className="list-item" onClick={() => setExpense(e)}>
                    <div className="icon-badge">
                      <Icon />
                    </div>
                    <div className="grow">
                      <div className="title">{e.note || label}</div>
                      <div className="sub">{e.status === 'pending' ? 'Waiting for your approval' : 'Approved'}</div>
                    </div>
                    <span className="amount">
                      <Money value={e.amount} />
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </Sheet>

      {editing && (
        <PaymentSheet ledger={ledger} week={week} existing={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />
      )}
      {expense && <ExpenseSheet ledgers={[ledger]} existing={expense} onClose={() => setExpense(null)} />}
      {excusing && (
        <Sheet
          title="Excuse this week?"
          sub="It won’t count as owed. Use it when the keke was off the road."
          onClose={() => setExcusing(false)}
          actions={
            <button
              className="btn btn-dark btn-block"
              onClick={async () => {
                const ok = await run((b) => b.setWaiver(snapshot.business.id, v.id, week.due, reason.trim()), 'Week excused');
                if (ok) setExcusing(false);
              }}
            >
              <Ban /> Excuse week {week.number}
            </button>
          }
        >
          <div className="field">
            <label htmlFor="waive-reason">Reason (optional)</label>
            <input id="waive-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Gearbox repair" maxLength={140} />
          </div>
        </Sheet>
      )}
    </>
  );
}
