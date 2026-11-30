import { CircleCheck, CircleHelp, Hourglass, MessageCircle, PartyPopper, Plus, Send, TriangleAlert, Wrench, X } from 'lucide-react';
import { useState } from 'react';
import { useReady } from '../../data/AppContext';
import { useLedgers } from '../../data/hooks';
import { formatLong, formatRelative, formatShort } from '../../domain/dates';
import { payableWeeks } from '../../domain/ledger';
import { naira } from '../../domain/money';
import type { ISODate, Payment } from '../../domain/types';
import { CATEGORIES, Empty, greeting, Money, StatusPill } from '../../ui/bits';
import { KekeArt } from '../../ui/KekeMark';
import { ReceiptThumb } from '../../ui/Receipt';
import { Sheet } from '../../ui/Sheet';
import { ExpenseSheet } from '../ExpenseSheet';
import { TopBar } from '../TopBar';
import { PayFlow } from './PayFlow';

type FlowState = { weekDue?: ISODate; amount?: number; editAmount?: boolean; resume?: Payment } | null;

export function ManagerHome() {
  const { me, snapshot, today } = useReady();
  const ledgers = useLedgers();
  const [idx, setIdx] = useState(0);
  const ledger = ledgers[Math.min(idx, ledgers.length - 1)];
  const [flow, setFlow] = useState<FlowState>(null);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const owner = snapshot.members.find((m) => m.role === 'owner');
  const ownerName = owner?.name && owner.name !== 'Owner' ? owner.name : 'your boss';
  const OwnerName = ownerName[0].toUpperCase() + ownerName.slice(1);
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
  const amount = target?.remaining ?? 0;
  const mine = ledger.weeks
    .flatMap((w) => w.payments)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 8);
  const unfinished = mine.filter((p) => p.recordedBy === me.id && p.status === 'pending' && p.source === 'app' && !p.sharedAt);
  const myExpenses = snapshot.expenses
    .filter((e) => e.vehicleId === ledger.vehicle.id && e.recordedBy === me.id)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 5);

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

        {unfinished.map((p) => (
          <div key={p.id} className="card unfinished" role="alert">
            <div className="card-head">
              <div className="icon-badge bad">
                <TriangleAlert />
              </div>
              <div className="grow" style={{ flex: 1 }}>
                <b>Not finished</b>
                <div className="small">
                  {naira(p.amount)} for {formatShort(p.weekDue)} hasn’t been sent to {ownerName} on WhatsApp yet.
                </div>
              </div>
            </div>
            <button className="btn btn-good" onClick={() => setFlow({ resume: p })}>
              <MessageCircle /> Finish: send on WhatsApp
            </button>
          </div>
        ))}

        <section className="hero" aria-label="This week">
          <KekeArt className="hero-art" />
          <div className="hero-row">
            <span className="eyebrow">{focus ? 'This week' : 'First payment'}</span>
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
              <p className="hero-sub">Sent with the receipt. {OwnerName} will confirm once it shows in OPay. Nothing else to do.</p>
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
            <button className="btn btn-primary btn-xl btn-block" onClick={() => setFlow({ weekDue: target.due, amount })}>
              <CircleCheck />
              I have sent {naira(amount)}
            </button>
          )}
          {(settled || (waiting && amount === 0)) && target && (
            <button className="btn btn-soft btn-block" onClick={() => setFlow({ weekDue: target.due, amount: target.remaining })}>
              <Send /> Pay the next week early
            </button>
          )}
          {!settled && !(waiting && amount === 0) && (
            <p className="hero-sub small" style={{ textAlign: 'center' }}>
              Then add the receipt and send it to {ownerName} on WhatsApp.
            </p>
          )}
        </section>

        <div className="btn-row">
          <button className="btn btn-soft" onClick={() => setFlow({ weekDue: target?.due, editAmount: true })}>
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
                <button key={w.due} className="list-item" onClick={() => setFlow({ weekDue: w.due, amount: w.remaining })}>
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
                  {p.receipt ? (
                    <ReceiptThumb refValue={p.receipt} size={44} />
                  ) : (
                    <div className={`icon-badge ${p.status === 'confirmed' ? 'good' : 'wait'}`}>
                      {p.status === 'confirmed' ? <CircleCheck /> : <Hourglass />}
                    </div>
                  )}
                  <div className="grow">
                    <div className="title">
                      <Money value={p.amount} />
                    </div>
                    <div className="sub">
                      {formatShort(p.paidOn)}
                      {p.source === 'app' && (p.sharedAt ? ' · sent on WhatsApp' : ' · not sent on WhatsApp')}
                    </div>
                  </div>
                  <span className={`pill ${p.status === 'confirmed' ? 'paid' : p.status === 'rejected' ? 'missed' : 'awaiting'}`}>
                    {p.status === 'confirmed' ? <CircleCheck /> : p.status === 'rejected' ? <X /> : <Hourglass />}
                    {p.status === 'confirmed' ? 'Confirmed' : p.status === 'rejected' ? 'Not received' : 'Waiting'}
                  </span>
                </div>
              ))}
            </div>
          )}
          {mine.some((p) => p.status === 'rejected') && (
            <p className="small" style={{ color: 'var(--bad)' }}>
              “Not received” means {ownerName} didn’t see that money in OPay. Call {ownerName} to sort it out.
            </p>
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
                    {e.receipt ? (
                      <ReceiptThumb refValue={e.receipt} size={44} />
                    ) : (
                      <div className="icon-badge">
                        <Icon />
                      </div>
                    )}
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

      {flow && (
        <PayFlow
          ledger={ledger}
          weekDue={flow.weekDue}
          amount={flow.amount}
          editAmount={flow.editAmount}
          resume={flow.resume}
          onClose={() => setFlow(null)}
        />
      )}
      {expenseOpen && <ExpenseSheet ledgers={[ledger]} onClose={() => setExpenseOpen(false)} />}
      {helpOpen && (
        <Sheet title="How this works" onClose={() => setHelpOpen(false)}>
          <ol className="help-steps">
            <li>Send the weekly money{payTo ? ` to ${payTo}` : ''} as you always do.</li>
            <li>
              Open this app and tap the big <b>yellow button</b>.
            </li>
            <li>Add the receipt: a screenshot from OPay or a photo.</li>
            <li>
              Tap <b>Send on WhatsApp</b>, pick {ownerName}’s chat and press send. The photo goes with the message.
            </li>
            <li>{OwnerName} checks OPay and confirms. You’ll see a green tick.</li>
          </ol>
          <p className="muted small">
            Spent money on the keke? Tap <b>I paid for a repair</b> and add a photo, so it’s counted.
          </p>
        </Sheet>
      )}
    </>
  );
}
