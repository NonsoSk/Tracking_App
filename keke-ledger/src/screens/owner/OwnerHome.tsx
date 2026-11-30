import { Banknote, Check, Flame, MessageCircle, PiggyBank, Scale, Wallet, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useReady } from '../../data/AppContext';
import { useLedgers, useMemberName } from '../../data/hooks';
import { formatDuration, formatMonthYear, formatRelative, formatShort } from '../../domain/dates';
import { buildPayback, type VehicleLedger, type Week } from '../../domain/ledger';
import { naira, nairaShort } from '../../domain/money';
import type { Expense, Payment } from '../../domain/types';
import { CATEGORIES, greeting, Money, StatusPill } from '../../ui/bits';
import { ProgressRing, WeekStrip, WeeklyBars } from '../../ui/charts';
import { KekeArt } from '../../ui/KekeMark';
import { ReceiptThumb } from '../../ui/Receipt';
import { ExpenseSheet } from '../ExpenseSheet';
import { TopBar } from '../TopBar';
import { WeekSheet } from './WeekSheet';

export function VehicleChips({
  ledgers,
  value,
  onChange,
  allowAll = true,
}: {
  ledgers: VehicleLedger[];
  value: string;
  onChange: (id: string) => void;
  allowAll?: boolean;
}) {
  if (ledgers.length < 2) return null;
  return (
    <div className="chips">
      {allowAll && (
        <button className="chip" aria-pressed={value === 'all'} onClick={() => onChange('all')}>
          All kekes
        </button>
      )}
      {ledgers.map((l) => (
        <button key={l.vehicle.id} className="chip" aria-pressed={value === l.vehicle.id} onClick={() => onChange(l.vehicle.id)}>
          {l.vehicle.name}
        </button>
      ))}
    </div>
  );
}

export function OwnerHome({ onOpenTab }: { onOpenTab: (tab: 'weeks' | 'money' | 'profit') => void }) {
  const { snapshot, today, me, run, backend } = useReady();
  const nameOf = useMemberName();
  const ledgers = useLedgers();
  const [sel, setSel] = useState('all');
  const active = sel === 'all' ? ledgers : ledgers.filter((l) => l.vehicle.id === sel);
  const payback = useMemo(() => buildPayback(active, today), [active, today]);
  const [openWeek, setOpenWeek] = useState<{ ledger: VehicleLedger; week: Week } | null>(null);
  const [openExpense, setOpenExpense] = useState<Expense | null>(null);

  const pendingPayments = active.flatMap((l) => l.pendingPayments.map((p) => ({ p, l })));
  const pendingExpenses = active.flatMap((l) => l.pendingExpenses.map((e) => ({ e, l })));
  const totals = active.reduce(
    (t, l) => ({
      received: t.received + l.totals.received,
      expenses: t.expenses + l.totals.expenses,
      net: t.net + l.totals.net,
      arrears: t.arrears + l.totals.arrears,
    }),
    { received: 0, expenses: 0, net: 0, arrears: 0 },
  );

  const confirm = (p: Payment) =>
    run((b) => b.updatePayment(p.id, { status: 'confirmed' }), `${naira(p.amount)} confirmed`, () =>
      backend.updatePayment(p.id, { status: 'pending' }),
    );
  const reject = (p: Payment) =>
    run((b) => b.updatePayment(p.id, { status: 'rejected' }), 'Marked as not received', () =>
      backend.updatePayment(p.id, { status: 'pending' }),
    );

  const single = active.length === 1 ? active[0] : null;

  return (
    <>
      <TopBar eyebrow={`${greeting()}${me.name && me.name !== 'Owner' ? `, ${me.name}` : ''}`} title={snapshot.business.name} />
      <div className="screen">
        <VehicleChips ledgers={ledgers} value={sel} onChange={setSel} />

        {(pendingPayments.length > 0 || pendingExpenses.length > 0) && (
          <section className="card attention" aria-label="Waiting for you">
            <div className="card-head">
              <h2>Waiting for you</h2>
              <span className="count">{pendingPayments.length + pendingExpenses.length}</span>
            </div>
            <div className="list">
              {pendingPayments.map(({ p, l }) => (
                <div key={p.id} className="list-item" style={{ flexWrap: 'wrap' }}>
                  {p.receipt ? (
                    <ReceiptThumb refValue={p.receipt} />
                  ) : (
                    <div className="icon-badge wait">
                      <Banknote />
                    </div>
                  )}
                  <div className="grow">
                    <div className="title">
                      {nameOf(p.recordedBy)} sent <Money value={p.amount} />
                    </div>
                    <div className="sub">
                      For week due {formatShort(p.weekDue)} · sent {formatRelative(p.paidOn, today)}
                      {ledgers.length > 1 ? ` · ${l.vehicle.name}` : ''}
                    </div>
                    {p.source === 'app' && (
                      <div className={`tag ${p.sharedAt ? 'good' : 'warn'}`}>
                        <MessageCircle size={13} /> {p.sharedAt ? 'Receipt sent on WhatsApp' : 'Not sent on WhatsApp yet'}
                      </div>
                    )}
                  </div>
                  <div className="btn-row" style={{ width: '100%' }}>
                    <button className="btn btn-sm btn-danger" onClick={() => reject(p)}>
                      <X /> Not received
                    </button>
                    <button className="btn btn-sm btn-good" onClick={() => confirm(p)}>
                      <Check /> Confirm, I got it
                    </button>
                  </div>
                </div>
              ))}
              {pendingExpenses.map(({ e }) => {
                const { Icon, label } = CATEGORIES[e.category];
                return (
                  <button key={e.id} className="list-item" onClick={() => setOpenExpense(e)}>
                    {e.receipt ? (
                      <ReceiptThumb refValue={e.receipt} />
                    ) : (
                      <div className="icon-badge keke">
                        <Icon />
                      </div>
                    )}
                    <div className="grow">
                      <div className="title">
                        {nameOf(e.recordedBy)} spent <Money value={e.amount} />
                      </div>
                      <div className="sub">
                        {e.note || label}
                        {e.deductedFromWeek ? ' · from the weekly money' : ''}
                      </div>
                    </div>
                    <span className="btn btn-sm btn-dark">Review</span>
                  </button>
                );
              })}
            </div>
            <p className="small muted">Tap a receipt to see it full size. Check your OPay history before you confirm.</p>
          </section>
        )}

        {single && single.focusWeek && (
          <section className="hero" aria-label="This week">
            <KekeArt className="hero-art" />
            <div className="hero-row">
              <span className="eyebrow">
                Week {single.focusWeek.number} · due {formatShort(single.focusWeek.due)}
              </span>
              <StatusPill status={single.focusWeek.status} />
            </div>
            <div className="hero-amount">
              {naira(single.focusWeek.covered)}
              <span className="of"> of {naira(single.focusWeek.expected)}</span>
            </div>
            <div className="bar" aria-hidden="true">
              <i className="fill-good" style={{ width: `${Math.min(100, (single.focusWeek.covered / Math.max(1, single.focusWeek.expected)) * 100)}%` }} />
              <i
                className="fill-wait"
                style={{
                  width: `${Math.min(100, ((single.focusWeek.pending + single.focusWeek.deductedPending) / Math.max(1, single.focusWeek.expected)) * 100)}%`,
                }}
              />
            </div>
            <div className="hero-meta">
              <span>
                Owed from before
                <b>{totals.arrears > 0 ? naira(totals.arrears) : 'Nothing'}</b>
              </span>
              <span>
                On time in a row
                <b>
                  {single.streak} week{single.streak === 1 ? '' : 's'}
                </b>
              </span>
              <span>
                Manager
                <b>{nameOf(single.vehicle.managerId)}</b>
              </span>
            </div>
            <button className="btn btn-soft btn-block" onClick={() => setOpenWeek({ ledger: single, week: single.focusWeek! })}>
              Open this week
            </button>
          </section>
        )}

        {!single && (
          <section className="card" aria-label="This week">
            <div className="card-head">
              <h2>This week</h2>
            </div>
            <div className="list">
              {active.map((l) =>
                l.focusWeek ? (
                  <button key={l.vehicle.id} className="list-item" onClick={() => setOpenWeek({ ledger: l, week: l.focusWeek! })}>
                    <div className="grow">
                      <div className="title">{l.vehicle.name}</div>
                      <div className="sub">
                        <Money value={l.focusWeek.covered} /> of {naira(l.focusWeek.expected)} · due {formatShort(l.focusWeek.due)}
                      </div>
                    </div>
                    <StatusPill status={l.focusWeek.status} />
                  </button>
                ) : null,
              )}
            </div>
          </section>
        )}

        <button className="card" style={{ border: 0, textAlign: 'left', cursor: 'pointer' }} onClick={() => onOpenTab('profit')}>
          <div className="payback">
            <ProgressRing value={payback.progress} size={104} />
            <div className="text">
              <span className="small muted">{payback.recovered ? 'You’re in profit' : 'Paid back so far'}</span>
              <span className="big">
                {payback.recovered ? naira(payback.profit) : nairaShort(Math.max(0, payback.net))}
                {!payback.recovered && <span className="muted small"> of {nairaShort(payback.investment)}</span>}
              </span>
              <span className="small" style={{ color: 'var(--ink-2)' }}>
                {payback.recovered
                  ? `Profit after the keke paid for itself${payback.recoveredOn ? ` on ${formatShort(payback.recoveredOn)}` : ''}.`
                  : payback.breakEvenDate
                    ? `At this pace, fully paid back by ${formatMonthYear(payback.breakEvenDate)} (${formatDuration(payback.weeksLeft!)}).`
                    : 'Add what the keke cost in Settings to see when it pays for itself.'}
              </span>
            </div>
          </div>
        </button>

        {single && (
          <section className="card">
            <div className="card-head">
              <h2>Last 12 weeks</h2>
              {single.streak >= 2 && (
                <span className="pill paid">
                  <Flame /> {single.streak} on time
                </span>
              )}
            </div>
            <WeekStrip weeks={single.weeks} onPick={(w) => setOpenWeek({ ledger: single, week: w })} />
            <div className="legend">
              <span>
                <i style={{ background: 'var(--good)' }} /> Paid
              </span>
              <span>
                <i style={{ background: 'var(--wait)' }} /> To confirm
              </span>
              <span>
                <i style={{ background: 'var(--warn)' }} /> Part / late
              </span>
              <span>
                <i style={{ background: 'var(--bad)' }} /> Not paid
              </span>
              <span>
                <i style={{ background: 'var(--line)' }} /> Excused
              </span>
            </div>
            <button className="btn btn-soft" onClick={() => onOpenTab('weeks')}>
              See all weeks
            </button>
          </section>
        )}

        <div className="stats">
          <div className="stat">
            <span className="label">
              <Wallet /> Received
            </span>
            <span className="value">{nairaShort(totals.received)}</span>
          </div>
          <button className="stat" style={{ border: 0, textAlign: 'left' }} onClick={() => onOpenTab('money')}>
            <span className="label">
              <Banknote /> Spent on keke
            </span>
            <span className="value">{nairaShort(totals.expenses)}</span>
          </button>
          <div className="stat">
            <span className="label">
              <PiggyBank /> Kept
            </span>
            <span className={`value ${totals.net < 0 ? 'bad' : ''}`}>{nairaShort(totals.net)}</span>
          </div>
          <div className="stat">
            <span className="label">
              <Scale /> {totals.arrears < 0 ? 'Paid ahead' : 'Owed to you'}
            </span>
            <span className={`value ${totals.arrears > 0 ? 'bad' : 'good'}`}>{nairaShort(Math.abs(totals.arrears))}</span>
          </div>
        </div>

        {single && single.weeklyNet.length > 1 && (
          <section className="card">
            <div className="card-head">
              <h2>Kept each week</h2>
              <span className="small muted">after spending</span>
            </div>
            <WeeklyBars points={single.weeklyNet} />
          </section>
        )}
      </div>

      {openWeek && <WeekSheet ledger={ledgers.find((l) => l.vehicle.id === openWeek.ledger.vehicle.id) ?? openWeek.ledger} week={openWeek.week} onClose={() => setOpenWeek(null)} />}
      {openExpense && <ExpenseSheet ledgers={ledgers} existing={openExpense} onClose={() => setOpenExpense(null)} />}
    </>
  );
}
