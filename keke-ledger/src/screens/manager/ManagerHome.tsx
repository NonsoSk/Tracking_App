import { CircleCheck, CircleHelp, Hourglass, MessageCircle, PartyPopper, Plus, Send, Undo2, Wrench, X } from 'lucide-react';
import { useState } from 'react';
import { useReady } from '../../data/AppContext';
import { useLedgers } from '../../data/hooks';
import { formatLong, formatRelative, formatShort } from '../../domain/dates';
import { payableWeeks } from '../../domain/ledger';
import { naira } from '../../domain/money';
import type { ISODate, Payment } from '../../domain/types';
import { CATEGORIES, Empty, greeting, Money, StatusPill, whatsappLink } from '../../ui/bits';
import { KekeArt } from '../../ui/KekeMark';
import { ReceiptPicker } from '../../ui/Receipt';
import { Sheet } from '../../ui/Sheet';
import { ExpenseSheet } from '../ExpenseSheet';
import { PaymentSheet } from '../PaymentSheet';
import { TopBar } from '../TopBar';

interface Done {
  payment: Payment | null;
  amount: number;
  weekDue: ISODate;
}

export function ManagerHome() {
  const { me, snapshot, today, run, backend } = useReady();
  const ledgers = useLedgers();
  const [idx, setIdx] = useState(0);
  const ledger = ledgers[Math.min(idx, ledgers.length - 1)];
  const [paySheet, setPaySheet] = useState<{ week?: string } | null>(null);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [busy, setBusy] = useState(false);
  const owner = snapshot.members.find((m) => m.role === 'owner');
  const ownerName = owner?.name && owner.name !== 'Owner' ? owner.name : 'your boss';
  const payTo = snapshot.business.payoutLabel;

  if (!ledger) {
    return (
      <>
        <TopBar eyebrow={greeting()} title={`Hello, ${me.name}`} />
        <div className="screen">
          <div className="card">
            <Empty icon={<Wrench />}>
              {snapshot.business.name} hasn’t linked you to a keke yet. Ask {ownerName} to choose you as the manager in Settings.
            </Empty>
          </div>
        </div>
      </>
    );
  }

  const focus = ledger.focusWeek;
  const payable = payableWeeks(ledger, today);
  const target = payable[0];
  const behind = ledger.weeks.filter((w) => w.overdue && w.remaining > 0).reverse();
  const settled = focus && (focus.status === 'paid' || focus.status === 'waived') && focus.remaining === 0;
  const waiting = focus?.status === 'awaiting';
  const firstWeek = !focus;
  const amount = target?.remaining ?? 0;
  const mine = [...ledger.weeks.flatMap((w) => w.payments)].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 8);
  const myExpenses = snapshot.expenses
    .filter((e) => e.vehicleId === ledger.vehicle.id && e.recordedBy === me.id)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 5);

  const quickPay = async () => {
    if (!target || busy) return;
    setBusy(true);
    let saved: Payment | null = null;
    const ok = await run(async (b) => {
      saved = await b.addPayment(
        { vehicleId: ledger.vehicle.id, weekDue: target.due, amount, paidOn: today, method: 'opay', note: null, receipt: null },
        me,
        snapshot.business.id,
      );
    });
    setBusy(false);
    if (ok) setDone({ payment: saved, amount, weekDue: target.due });
  };

  const heroTitle = firstWeek
    ? 'First payment'
    : settled
      ? 'This week'
      : focus.status === 'awaiting'
        ? 'This week · sent'
        : 'This week';

  return (
    <>
      <TopBar
        eyebrow={`${greeting()}, ${me.name}`}
        title={snapshot.business.name}
        right={
          <button className="icon-btn" aria-label="How this works" onClick={() => setHelpOpen(true)}>
            <CircleHelp />
          </button>
        }
      />
      <div className="screen">
        {ledgers.length > 1 && (
          <div className="chips">
            {ledgers.map((l, i) => (
              <button key={l.vehicle.id} className="chip" aria-pressed={i === idx} onClick={() => setIdx(i)}>
                {l.vehicle.name}
              </button>
            ))}
          </div>
        )}

        <section className="hero" aria-label="This week">
          <KekeArt className="hero-art" />
          <div className="hero-row">
            <span className="eyebrow">{heroTitle}</span>
            {focus && <StatusPill status={focus.status} manager />}
          </div>

          {settled ? (
            <>
              <div className="hero-amount" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <PartyPopper size={40} color="var(--keke)" /> All done
              </div>
              <p className="hero-sub">
                {focus.status === 'waived' ? 'This week was excused.' : `Thank you! ${naira(focus.covered)} confirmed.`} Next payment is due{' '}
                <b style={{ color: 'var(--hero-ink)' }}>{formatLong(ledger.nextDue)}</b>.
              </p>
            </>
          ) : waiting && amount === 0 ? (
            <>
              <div className="hero-amount num">{naira(focus.pending + focus.deductedPending + focus.covered)}</div>
              <p className="hero-sub">
                You said you sent it. {ownerName[0].toUpperCase() + ownerName.slice(1)} will confirm once it shows in OPay. Nothing else to do.
              </p>
            </>
          ) : (
            <>
              <div className="hero-amount num">
                {naira(amount)}
                {target && target.remaining < target.expected && <span className="of"> left of {naira(target.expected)}</span>}
              </div>
              <p className="hero-sub">
                Due <b style={{ color: 'var(--hero-ink)' }}>{target ? formatLong(target.due) : ''}</b>
                {target && ` (${formatRelative(target.due, today)})`}
                {payTo ? (
                  <>
                    <br />
                    Send to <b style={{ color: 'var(--hero-ink)' }}>{payTo}</b>
                  </>
                ) : null}
              </p>
            </>
          )}

          {!settled && !(waiting && amount === 0) && target && (
            <button className="btn btn-primary btn-xl btn-block" onClick={quickPay} disabled={busy}>
              <CircleCheck />
              {busy ? 'Saving…' : `I have sent ${naira(amount)}`}
            </button>
          )}
          {(settled || (waiting && amount === 0)) && target && (
            <button className="btn btn-soft btn-block" onClick={() => setPaySheet({ week: target.due })}>
              <Send /> Pay the next week early
            </button>
          )}
        </section>

        <div className="btn-row">
          <button className="btn btn-soft" onClick={() => setPaySheet({})}>
            <Plus /> I sent a different amount
          </button>
          <button className="btn btn-soft" onClick={() => setExpenseOpen(true)}>
            <Wrench /> I paid for a repair
          </button>
        </div>

        {behind.length > 0 && (
          <div className="card attention">
            <div className="card-head">
              <h2>Still owed from before</h2>
              <span className="num" style={{ fontWeight: 800 }}>
                {naira(behind.reduce((s, w) => s + w.remaining, 0))}
              </span>
            </div>
            <div className="list">
              {behind.slice(0, 4).map((w) => (
                <button key={w.due} className="list-item" onClick={() => setPaySheet({ week: w.due })}>
                  <div className="grow">
                    <div className="title">Week due {formatShort(w.due)}</div>
                    <div className="sub">{w.covered > 0 ? `${naira(w.covered)} paid, ${naira(w.remaining)} left` : 'Nothing paid yet'}</div>
                  </div>
                  <span className="btn btn-sm btn-dark">Pay</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="card">
          <div className="card-head">
            <h2>Your payments</h2>
          </div>
          {mine.length === 0 ? (
            <Empty icon={<Send />}>When you send money and tap the yellow button, it shows here.</Empty>
          ) : (
            <div className="list">
              {mine.map((p) => (
                <div key={p.id} className="list-item">
                  <div className={`icon-badge ${p.status === 'confirmed' ? 'good' : p.status === 'rejected' ? 'bad' : 'wait'}`}>
                    {p.status === 'confirmed' ? <CircleCheck /> : p.status === 'rejected' ? <X /> : <Hourglass />}
                  </div>
                  <div className="grow">
                    <div className="title">
                      <Money value={p.amount} />
                    </div>
                    <div className="sub">
                      {p.status === 'confirmed' ? 'Confirmed' : p.status === 'rejected' ? 'Not received. Talk to ' + ownerName : 'Waiting for confirmation'} ·{' '}
                      {formatShort(p.paidOn)}
                    </div>
                  </div>
                  {p.status === 'pending' && p.recordedBy === me.id && (
                    <button
                      className="btn btn-sm btn-ghost"
                      onClick={() =>
                        run((b) => b.deletePayment(p.id), 'Payment cancelled', () =>
                          backend.addPayment({ ...p }, me, snapshot.business.id),
                        )
                      }
                    >
                      <Undo2 /> Cancel
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {myExpenses.length > 0 && (
          <div className="card">
            <div className="card-head">
              <h2>Money you spent on the keke</h2>
            </div>
            <div className="list">
              {myExpenses.map((e) => {
                const { Icon, label } = CATEGORIES[e.category];
                return (
                  <div key={e.id} className="list-item">
                    <div className="icon-badge">
                      <Icon />
                    </div>
                    <div className="grow">
                      <div className="title">{e.note || label}</div>
                      <div className="sub">
                        {e.status === 'approved' ? 'Approved' : e.status === 'rejected' ? 'Not approved' : 'Waiting for approval'} · {formatShort(e.spentOn)}
                      </div>
                    </div>
                    <span className="amount">
                      <Money value={e.amount} />
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {paySheet && (
        <PaymentSheet
          ledger={ledger}
          week={payable.find((w) => w.due === paySheet.week) ?? (paySheet.week ? ledger.weeks.find((w) => w.due === paySheet.week) : undefined)}
          onClose={() => setPaySheet(null)}
          onSaved={(p, amt) => setDone({ payment: p, amount: amt, weekDue: p?.weekDue ?? target?.due ?? today })}
        />
      )}
      {expenseOpen && <ExpenseSheet ledgers={[ledger]} onClose={() => setExpenseOpen(false)} />}
      {helpOpen && (
        <Sheet title="How this works" onClose={() => setHelpOpen(false)}>
          <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 12, fontSize: 16 }}>
            <li>Send the weekly money{payTo ? ` to ${payTo}` : ''} as you always do.</li>
            <li>
              Open this app and tap the big <b>yellow button</b>. That’s all.
            </li>
            <li>{ownerName[0].toUpperCase() + ownerName.slice(1)} checks OPay and confirms. You’ll see a green tick.</li>
            <li>
              If you spent money on the keke, tap <b>I paid for a repair</b> so it’s counted.
            </li>
          </ol>
          <p className="muted small">Tip: add this app to your home screen so it opens like any other app.</p>
        </Sheet>
      )}
      {done && (
        <SuccessScreen
          done={done}
          ownerName={ownerName}
          ownerPhone={owner?.phone ?? null}
          businessId={snapshot.business.id}
          onUndo={
            done.payment
              ? async () => {
                  const ok = await run((b) => b.deletePayment(done.payment!.id), 'Cancelled');
                  if (ok) setDone(null);
                }
              : undefined
          }
          onReceipt={
            done.payment
              ? (ref) => run((b) => b.updatePayment(done.payment!.id, { receipt: ref }), ref ? 'Photo added' : undefined)
              : undefined
          }
          onClose={() => setDone(null)}
        />
      )}
    </>
  );
}

function SuccessScreen({
  done,
  ownerName,
  ownerPhone,
  businessId,
  onUndo,
  onReceipt,
  onClose,
}: {
  done: Done;
  ownerName: string;
  ownerPhone: string | null;
  businessId: string;
  onUndo?: () => void;
  onReceipt?: (ref: string | null) => void;
  onClose: () => void;
}) {
  const [receipt, setReceipt] = useState<string | null>(null);
  const message = `Hello, I have sent ${naira(done.amount)} for the week due ${formatShort(done.weekDue)}. I have marked it in Keke Ledger.`;
  return (
    <div className="success" role="dialog" aria-modal="true" aria-label="Payment recorded">
      <div className="tick">
        <CircleCheck />
      </div>
      <h2>Done!</h2>
      <p>
        <b style={{ color: 'var(--hero-ink)' }}>{naira(done.amount)}</b> for the week due {formatShort(done.weekDue)} is recorded.{' '}
        {ownerName[0].toUpperCase() + ownerName.slice(1)} will confirm it.
      </p>
      <div className="actions">
        <a className="btn btn-good btn-block" href={whatsappLink(ownerPhone, message)} target="_blank" rel="noreferrer">
          <MessageCircle /> Tell {ownerName} on WhatsApp
        </a>
        {onReceipt && (
          <ReceiptPicker
            businessId={businessId}
            value={receipt}
            label="Add receipt photo (optional)"
            onChange={(ref) => {
              setReceipt(ref);
              onReceipt(ref);
            }}
          />
        )}
        <button className="btn btn-primary btn-block" onClick={onClose}>
          Close
        </button>
        {onUndo && (
          <button className="btn btn-ghost btn-block" onClick={onUndo}>
            <Undo2 /> Undo, I haven’t sent it
          </button>
        )}
      </div>
    </div>
  );
}
