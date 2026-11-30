import { Ban, Banknote, CircleCheck, CircleHelp, Copy, Hourglass, MessageCircle, TriangleAlert, Wrench } from 'lucide-react';
import { useState } from 'react';
import { useReady } from '../../data/AppContext';
import { useLedgers } from '../../data/hooks';
import { formatLong, formatRelative, formatShort } from '../../domain/dates';
import { payableWeeks } from '../../domain/ledger';
import { naira } from '../../domain/money';
import type { ISODate, Payment } from '../../domain/types';
import { CATEGORIES, Empty, greeting, StatusPill } from '../../ui/bits';
import { ReceiptThumb } from '../../ui/Receipt';
import { Sheet } from '../../ui/Sheet';
import { SecuritySettings } from '../../security/SecuritySettings';
import { ExpenseSheet } from '../ExpenseSheet';
import { HomeBand } from '../TopBar';
import { PayFlow } from './PayFlow';

type FlowState = { weekDue?: ISODate; amount?: number; editAmount?: boolean; resume?: Payment } | null;

export function ManagerHome() {
  const { me, snapshot, today, toast } = useReady();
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
  const accountDigits = payTo.replace(/[^\d*]/g, '');

  const band = (
    <HomeBand
      hello={`${greeting()}, ${me.name}`}
      name={snapshot.business.name}
      avatar={me.name}
      right={
        <button className="icon-btn" aria-label="Help and security" onClick={() => setHelpOpen(true)}>
          <CircleHelp />
        </button>
      }
    />
  );

  if (!ledger) {
    return (
      <>
        {band}
        <div className="summary">
          <Empty icon={<Wrench />}>
            {snapshot.business.name} hasn’t linked you to a keke yet. Ask {ownerName} to choose you as the manager in Settings.
          </Empty>
        </div>
      </>
    );
  }

  const focus = ledger.focusWeek;
  const payable = payableWeeks(ledger, today);
  // The main panel is about this week (or the next one once this week is sent).
  // Older unpaid weeks are listed under Outstanding.
  const target = payable.find((w) => !w.overdue) ?? payable[0];
  const behind = ledger.weeks.filter((w) => w.overdue && w.remaining > 0).reverse();
  const settled = focus && (focus.status === 'paid' || focus.status === 'waived') && focus.remaining === 0;
  const done = Boolean(focus && focus.remaining === 0 && (settled || focus.status === 'awaiting'));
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
      {band}

      <section className="summary" aria-label="This week">
        <div className="card-head">
          <div className="summary-label">{done ? 'This week' : focus ? 'Due this week' : 'First payment'}</div>
          {focus && <StatusPill status={focus.status} manager />}
        </div>
        {done ? (
          <div>
            <div className="summary-amount" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {settled ? (
                focus.status === 'waived' ? (
                  <Ban size={26} color="var(--ink-3)" aria-hidden="true" />
                ) : (
                  <CircleCheck size={26} color="var(--pos)" aria-hidden="true" />
                )
              ) : (
                <Hourglass size={26} color="var(--info)" aria-hidden="true" />
              )}
              {settled ? (focus.status === 'waived' ? 'Excused' : 'Paid') : 'Sent'}
            </div>
            <p className="muted small" style={{ marginTop: 4 }}>
              {settled ? `${naira(focus.covered)} confirmed by ${OwnerName}.` : `Waiting for ${ownerName} to confirm.`} Next payment due{' '}
              {formatLong(ledger.nextDue)}.
            </p>
          </div>
        ) : (
          <>
            <div>
              <div className="summary-amount">
                {naira(amount)}
                {target && target.remaining < target.expected && <span className="of"> left of {naira(target.expected)}</span>}
              </div>
              {target && (
                <p className="muted small" style={{ marginTop: 2 }}>
                  Due {formatLong(target.due)}
                  {target.due >= today ? ` (${formatRelative(target.due, today)})` : ''}
                </p>
              )}
            </div>
            {payTo && (
              <div className="details">
                <div>
                  <span className="k">Pay to</span>
                  <span className="v" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {payTo}
                    {/\d{6,}/.test(accountDigits.replace(/\*/g, '')) && (
                      <button
                        className="eye"
                        aria-label="Copy account number"
                        onClick={() =>
                          navigator.clipboard.writeText(accountDigits.replace(/\*/g, '')).then(
                            () => toast('Account number copied'),
                            () => toast('Press and hold to copy', 'info'),
                          )
                        }
                      >
                        <Copy />
                      </button>
                    )}
                  </span>
                </div>
              </div>
            )}
          </>
        )}
        {!done && target && (
          <button className="btn btn-primary btn-block btn-lg" onClick={() => setFlow({ weekDue: target.due, amount })}>
            I have sent {naira(amount)}
          </button>
        )}
        {done && target && (
          <button className="btn btn-soft btn-block" onClick={() => setFlow({ weekDue: target.due, amount: target.remaining })}>
            Pay the next week early
          </button>
        )}
      </section>

      <div className="screen" style={{ paddingTop: 16 }}>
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
              <div className="grow">
                <b>Not finished</b>
                <div className="small">
                  The receipt for {naira(p.amount)} ({formatShort(p.weekDue)}) hasn’t been sent to {ownerName} on WhatsApp.
                </div>
              </div>
            </div>
            <button className="btn btn-dark" onClick={() => setFlow({ resume: p })}>
              <MessageCircle /> Send it now
            </button>
          </div>
        ))}

        <nav className="quick" aria-label="Quick actions" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <button className="quick-btn" onClick={() => setFlow({ weekDue: target?.due, editAmount: true })}>
            <span className="qi">
              <Banknote />
            </span>
            Different amount
          </button>
          <button className="quick-btn" onClick={() => setExpenseOpen(true)}>
            <span className="qi">
              <Wrench />
            </span>
            Report expense
          </button>
          <button className="quick-btn" onClick={() => setHelpOpen(true)}>
            <span className="qi">
              <CircleHelp />
            </span>
            Help
          </button>
        </nav>

        {behind.length > 0 && (
          <>
            <div className="section-title">
              <h2>Outstanding</h2>
              <span className="num" style={{ fontWeight: 700, color: 'var(--neg)' }}>
                {naira(behind.reduce((s, w) => s + w.remaining, 0))}
              </span>
            </div>
            <section className="card tight">
              <div className="list">
                {behind.slice(0, 4).map((w) => (
                  <button key={w.due} className="list-item" onClick={() => setFlow({ weekDue: w.due, amount: w.remaining })}>
                    <div className="grow">
                      <div className="title">Week due {formatShort(w.due)}</div>
                      <div className="sub">{w.covered > 0 ? `${naira(w.covered)} paid` : 'Nothing paid yet'}</div>
                    </div>
                    <div className="amount-col">
                      <span className="amount">{naira(w.remaining)}</span>
                      <span className="pill missed">Pay now</span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}

        <div className="section-title">
          <h2>Your payments</h2>
        </div>
        <section className="card tight">
          {mine.length === 0 ? (
            <Empty icon={<Banknote />}>Payments you record show here.</Empty>
          ) : (
            <div className="list">
              {mine.map((p) => (
                <div key={p.id} className="list-item">
                  {p.receipt ? (
                    <ReceiptThumb refValue={p.receipt} size={40} />
                  ) : (
                    <div className="icon-badge">
                      <Banknote />
                    </div>
                  )}
                  <div className="grow">
                    <div className="title">Week due {formatShort(p.weekDue)}</div>
                    <div className="sub">
                      Sent {formatShort(p.paidOn)}
                      {p.source === 'app' && (p.sharedAt ? ' · shared on WhatsApp' : ' · not shared')}
                    </div>
                  </div>
                  <div className="amount-col">
                    <span className="amount">{naira(p.amount)}</span>
                    <span className={`pill ${p.status === 'confirmed' ? 'paid' : p.status === 'rejected' ? 'missed' : 'awaiting'}`}>
                      {p.status === 'confirmed' ? 'Confirmed' : p.status === 'rejected' ? 'Not received' : 'Pending'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
        {mine.some((p) => p.status === 'rejected') && (
          <p className="small" style={{ color: 'var(--neg)' }}>
            “Not received” means {ownerName} didn’t see that money arrive. Call {ownerName} to sort it out.
          </p>
        )}

        {myExpenses.length > 0 && (
          <>
            <div className="section-title">
              <h2>Expenses you reported</h2>
            </div>
            <section className="card tight">
              <div className="list">
                {myExpenses.map((e) => {
                  const { Icon, label } = CATEGORIES[e.category];
                  return (
                    <div key={e.id} className="list-item">
                      {e.receipt ? (
                        <ReceiptThumb refValue={e.receipt} size={40} />
                      ) : (
                        <div className="icon-badge">
                          <Icon />
                        </div>
                      )}
                      <div className="grow">
                        <div className="title">{e.note || label}</div>
                        <div className="sub">{formatShort(e.spentOn)}</div>
                      </div>
                      <div className="amount-col">
                        <span className="amount">{naira(e.amount)}</span>
                        <span className={`pill ${e.status === 'approved' ? 'paid' : e.status === 'rejected' ? 'missed' : 'awaiting'}`}>
                          {e.status === 'approved' ? 'Approved' : e.status === 'rejected' ? 'Declined' : 'Pending'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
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
        <Sheet title="Help" onClose={() => setHelpOpen(false)}>
          <section className="card">
            <div className="card-head">
              <h2>Each week</h2>
            </div>
            <ol className="help-steps">
              <li>Send the weekly money{payTo ? ` to ${payTo}` : ''}.</li>
              <li>
                Tap <b>I have sent</b> and add the receipt: a screenshot from your bank app, or a photo.
              </li>
              <li>
                Tap <b>Share to WhatsApp</b>, choose {ownerName}’s chat and press send. The receipt goes with the message.
              </li>
              <li>{OwnerName} confirms once the money shows. You’ll see “Confirmed”.</li>
            </ol>
          </section>
          <SecuritySettings />
        </Sheet>
      )}
    </>
  );
}
