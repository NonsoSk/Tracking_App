import { Banknote, Bell, Eye, EyeOff, FileSearch, HandCoins, LockKeyhole, MessageCircle, PieChart, Receipt, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useReady } from '../../data/AppContext';
import { useLedgers, useMemberName } from '../../data/hooks';
import { formatMonthYear, formatRelative, formatShort } from '../../domain/dates';
import { buildPayback, type VehicleLedger, type Week } from '../../domain/ledger';
import { naira, nairaShort } from '../../domain/money';
import type { Expense, Payment } from '../../domain/types';
import { useLock } from '../../security/LockProvider';
import { PinSetup } from '../../security/SecuritySettings';
import { CATEGORIES, greeting, StatusPill } from '../../ui/bits';
import { ReceiptThumb } from '../../ui/Receipt';
import type { OwnerTarget } from '../../App';
import { ExpenseSheet } from '../ExpenseSheet';
import { PaymentSheet } from '../PaymentSheet';
import { HomeBand, initials } from '../TopBar';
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

const HIDE_KEY = 'keke-ledger:hide-amounts';

/** Remembers whether the owner hid the amounts on the summary, like a bank app's eye button. */
export function useHiddenAmounts(): [boolean, () => void] {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setHidden((h) => {
      try {
        localStorage.setItem(HIDE_KEY, h ? '0' : '1');
      } catch {
        /* fine */
      }
      return !h;
    });
  return [hidden, toggle];
}

export const MASK = '₦ ••••••';

interface Activity {
  id: string;
  date: string;
  title: string;
  sub: string;
  amount: number;
  credit: boolean;
  status?: string;
  badge: React.ReactNode;
  onOpen?: () => void;
}

export function OwnerHome({ onOpen }: { onOpen: (t: OwnerTarget) => void }) {
  const { snapshot, today, me, run, backend } = useReady();
  const { hasPin, refresh } = useLock();
  const nameOf = useMemberName();
  const ledgers = useLedgers();
  const [hidden, toggleHidden] = useHiddenAmounts();
  const [openWeek, setOpenWeek] = useState<{ ledger: VehicleLedger; week: Week } | null>(null);
  const [openExpense, setOpenExpense] = useState<Expense | 'new' | null>(null);
  const [recordCash, setRecordCash] = useState(false);
  const [settingPin, setSettingPin] = useState(false);

  const payback = useMemo(() => buildPayback(ledgers, today), [ledgers, today]);
  const pendingPayments = ledgers.flatMap((l) => l.pendingPayments.map((p) => ({ p, l })));
  const pendingExpenses = ledgers.flatMap((l) => l.pendingExpenses.map((e) => ({ e, l })));
  const pendingCount = pendingPayments.length + pendingExpenses.length;
  const month = today.slice(0, 7);
  const receivedThisMonth = snapshot.payments
    .filter((p) => p.status === 'confirmed' && p.paidOn.startsWith(month) && ledgers.some((l) => l.vehicle.id === p.vehicleId))
    .reduce((s, p) => s + p.amount, 0);
  const outstanding = ledgers.reduce((s, l) => s + Math.max(0, l.totals.arrears), 0);

  const confirm = (p: Payment) =>
    run((b) => b.updatePayment(p.id, { status: 'confirmed' }), `${naira(p.amount)} confirmed`, () =>
      backend.updatePayment(p.id, { status: 'pending' }),
    );
  const reject = (p: Payment) =>
    run((b) => b.updatePayment(p.id, { status: 'rejected' }), 'Marked as not received', () =>
      backend.updatePayment(p.id, { status: 'pending' }),
    );

  const activity: Activity[] = useMemo(() => {
    const ids = new Set(ledgers.map((l) => l.vehicle.id));
    const items: Activity[] = [];
    for (const p of snapshot.payments) {
      if (!ids.has(p.vehicleId) || p.status === 'rejected') continue;
      const who = nameOf(p.recordedBy);
      items.push({
        id: p.id,
        date: p.paidOn,
        title: p.source === 'owner' ? 'Remittance · recorded by you' : `Remittance · ${who}`,
        sub: `${formatShort(p.paidOn)} · week due ${formatShort(p.weekDue)}`,
        amount: p.amount,
        credit: true,
        status: p.status === 'pending' ? 'Pending' : undefined,
        badge: <div className="icon-badge initials">{initials(p.source === 'owner' ? me.name : who)}</div>,
      });
    }
    for (const e of snapshot.expenses) {
      if (!ids.has(e.vehicleId) || e.status === 'rejected') continue;
      const { Icon, label } = CATEGORIES[e.category];
      items.push({
        id: e.id,
        date: e.spentOn,
        title: e.note || label,
        sub: `${formatShort(e.spentOn)} · ${label}`,
        amount: e.amount,
        credit: false,
        status: e.status === 'pending' ? 'To approve' : undefined,
        badge: (
          <div className="icon-badge">
            <Icon />
          </div>
        ),
        onOpen: () => setOpenExpense(e),
      });
    }
    return items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 6);
  }, [snapshot, ledgers, nameOf, me.name]);

  const first = ledgers[0];

  return (
    <>
      <HomeBand
        hello={greeting()}
        name={snapshot.business.name}
        avatar={me.name && me.name !== 'Owner' ? me.name : snapshot.business.name}
        right={
          <button
            className="icon-btn"
            aria-label={`${pendingCount} waiting for you`}
            onClick={() => document.getElementById('awaiting')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            <Bell />
            {pendingCount > 0 && <span className="badge">{pendingCount}</span>}
          </button>
        }
      />

      <section className="summary" aria-label="Summary">
        <div>
          <div className="summary-label">
            Received in {formatMonthYear(`${month}-01`)}
            <button className="eye" onClick={toggleHidden} aria-label={hidden ? 'Show amounts' : 'Hide amounts'}>
              {hidden ? <EyeOff /> : <Eye />}
            </button>
          </div>
          <div className="summary-amount">{hidden ? MASK : naira(receivedThisMonth)}</div>
        </div>
        <div className="summary-split">
          <div>
            <div className="k">Outstanding</div>
            <div className="v" style={{ color: outstanding > 0 && !hidden ? 'var(--neg)' : undefined }}>
              {hidden ? '••••' : outstanding > 0 ? naira(outstanding) : 'None'}
            </div>
          </div>
          <div>
            <div className="k">Paid back</div>
            <div className="v">
              {payback.investment > 0 ? `${Math.min(100, Math.round(payback.progress * 100))}%` : '—'}
              {payback.investment > 0 && !hidden && <span className="muted small" style={{ fontWeight: 500 }}> of {nairaShort(payback.investment)}</span>}
            </div>
          </div>
        </div>
      </section>

      <div className="screen" style={{ paddingTop: 16 }}>
        <nav className="quick" aria-label="Quick actions">
          <button className="quick-btn" onClick={() => onOpen('alert')}>
            <span className="qi">
              <FileSearch />
            </span>
            Check alert
          </button>
          <button className="quick-btn" onClick={() => setRecordCash(true)}>
            <span className="qi">
              <HandCoins />
            </span>
            Record cash
          </button>
          <button className="quick-btn" onClick={() => setOpenExpense('new')}>
            <span className="qi">
              <Receipt />
            </span>
            Add expense
          </button>
          <button className="quick-btn" onClick={() => onOpen('profit')}>
            <span className="qi">
              <PieChart />
            </span>
            Reports
          </button>
        </nav>

        {!hasPin && (
          <div className="notice" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <LockKeyhole style={{ color: 'var(--warn)' }} />
            <div className="grow small" style={{ minWidth: '12em' }}>
              <b>Protect your records.</b> Set a PIN so nobody who picks up your phone can open the app or delete anything.
            </div>
            <button className="btn btn-sm btn-dark" onClick={() => setSettingPin(true)}>
              Set app PIN
            </button>
          </div>
        )}

        {pendingCount > 0 && (
          <section className="card" id="awaiting" aria-label="Awaiting your confirmation">
            <div className="card-head">
              <h2>Awaiting your confirmation</h2>
              <span className="count">{pendingCount}</span>
            </div>
            <div className="list">
              {pendingPayments.map(({ p, l }) => (
                <div key={p.id} className="list-item" style={{ flexWrap: 'wrap' }}>
                  {p.receipt ? (
                    <ReceiptThumb refValue={p.receipt} size={46} />
                  ) : (
                    <div className="icon-badge wait">
                      <Banknote />
                    </div>
                  )}
                  <div className="grow">
                    <div className="title">{nameOf(p.recordedBy)}</div>
                    <div className="sub">
                      Week due {formatShort(p.weekDue)} · sent {formatRelative(p.paidOn, today)}
                      {ledgers.length > 1 ? ` · ${l.vehicle.name}` : ''}
                    </div>
                    {p.source === 'app' && (
                      <div className={`tag ${p.sharedAt ? 'good' : 'warn'}`}>
                        <MessageCircle size={13} /> {p.sharedAt ? 'Receipt sent on WhatsApp' : 'Not sent on WhatsApp yet'}
                      </div>
                    )}
                  </div>
                  <span className="amount credit">+{naira(p.amount)}</span>
                  <div className="btn-row" style={{ width: '100%' }}>
                    <button className="btn btn-sm btn-soft" onClick={() => reject(p)}>
                      <X /> Not received
                    </button>
                    <button className="btn btn-sm btn-primary" onClick={() => confirm(p)}>
                      Confirm receipt
                    </button>
                  </div>
                </div>
              ))}
              {pendingExpenses.map(({ e }) => {
                const { Icon, label } = CATEGORIES[e.category];
                return (
                  <button key={e.id} className="list-item" onClick={() => setOpenExpense(e)}>
                    {e.receipt ? (
                      <ReceiptThumb refValue={e.receipt} size={46} />
                    ) : (
                      <div className="icon-badge">
                        <Icon />
                      </div>
                    )}
                    <div className="grow">
                      <div className="title">Expense · {nameOf(e.recordedBy)}</div>
                      <div className="sub">
                        {e.note || label}
                        {e.deductedFromWeek ? ' · from the weekly money' : ''}
                      </div>
                    </div>
                    <div className="amount-col">
                      <span className="amount">−{naira(e.amount)}</span>
                      <span className="pill due">Review</span>
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="small muted">Check your OPay or bank app before confirming, or use Check alert.</p>
          </section>
        )}

        <div className="section-title">
          <h2>This week</h2>
          <button onClick={() => onOpen('weeks')}>All weeks</button>
        </div>
        <section className="card tight">
          <div className="list">
            {ledgers.map((l) =>
              l.focusWeek ? (
                <button key={l.vehicle.id} className="list-item" onClick={() => setOpenWeek({ ledger: l, week: l.focusWeek! })} style={{ flexWrap: 'wrap' }}>
                  <div className="grow">
                    <div className="title">
                      {l.vehicle.name}
                      {l.vehicle.plate ? <span className="muted"> · {l.vehicle.plate}</span> : null}
                    </div>
                    <div className="sub">
                      Week {l.focusWeek.number} · due {formatShort(l.focusWeek.due)} · {nameOf(l.vehicle.managerId)}
                    </div>
                  </div>
                  <StatusPill status={l.focusWeek.status} />
                  <div style={{ width: '100%' }}>
                    <div className="progress" aria-hidden="true">
                      <i
                        className={`fill${l.focusWeek.covered >= l.focusWeek.expected ? ' done' : ''}`}
                        style={{ width: `${Math.min(100, (l.focusWeek.covered / Math.max(1, l.focusWeek.expected)) * 100)}%` }}
                      />
                      <i
                        className="wait"
                        style={{ width: `${Math.min(100, ((l.focusWeek.pending + l.focusWeek.deductedPending) / Math.max(1, l.focusWeek.expected)) * 100)}%` }}
                      />
                    </div>
                    <div className="progress-meta" style={{ marginTop: 6 }}>
                      <span>{naira(l.focusWeek.covered)} received</span>
                      <span>of {naira(l.focusWeek.expected)}</span>
                    </div>
                  </div>
                </button>
              ) : null,
            )}
          </div>
        </section>

        <div className="section-title">
          <h2>Recent activity</h2>
          <button onClick={() => onOpen('weeks')}>See all</button>
        </div>
        <section className="card tight">
          <div className="list">
            {activity.length === 0 && <p className="muted small" style={{ padding: '14px 0' }}>Payments and expenses will show here.</p>}
            {activity.map((a) => {
              const inner = (
                <>
                  {a.badge}
                  <div className="grow">
                    <div className="title">{a.title}</div>
                    <div className="sub">{a.sub}</div>
                  </div>
                  <div className="amount-col">
                    <span className={`amount ${a.credit ? 'credit' : 'debit'}`}>
                      {hidden ? '••••' : `${a.credit ? '+' : '−'}${naira(a.amount)}`}
                    </span>
                    {a.status && <span className="pill awaiting">{a.status}</span>}
                  </div>
                </>
              );
              return a.onOpen ? (
                <button key={a.id} className="list-item" onClick={a.onOpen}>
                  {inner}
                </button>
              ) : (
                <div key={a.id} className="list-item">
                  {inner}
                </div>
              );
            })}
          </div>
        </section>

        {payback.investment > 0 && (
          <button className="card" onClick={() => onOpen('profit')} aria-label="Payback">
            <div className="card-head">
              <h2>{payback.recovered ? 'In profit' : 'Payback'}</h2>
              <span className="num" style={{ fontWeight: 700 }}>
                {payback.recovered ? (hidden ? '••••' : naira(payback.profit)) : `${Math.round(payback.progress * 100)}%`}
              </span>
            </div>
            <div className="progress">
              <i className={`fill${payback.recovered ? ' done' : ''}`} style={{ width: `${Math.min(100, Math.max(0, payback.progress) * 100)}%` }} />
            </div>
            <div className="progress-meta">
              <span>{hidden ? '••••' : `${nairaShort(Math.max(0, payback.net))} of ${nairaShort(payback.investment)}`}</span>
              <span>
                {payback.recovered
                  ? 'Keke has paid for itself'
                  : payback.breakEvenDate
                    ? `Estimated ${formatMonthYear(payback.breakEvenDate)}`
                    : 'No payback date yet'}
              </span>
            </div>
          </button>
        )}
      </div>

      {openWeek && (
        <WeekSheet
          ledger={ledgers.find((l) => l.vehicle.id === openWeek.ledger.vehicle.id) ?? openWeek.ledger}
          week={openWeek.week}
          onClose={() => setOpenWeek(null)}
        />
      )}
      {openExpense && <ExpenseSheet ledgers={ledgers} existing={openExpense === 'new' ? undefined : openExpense} onClose={() => setOpenExpense(null)} />}
      {recordCash && first && <PaymentSheet ledger={first} onClose={() => setRecordCash(false)} />}
      {settingPin && (
        <PinSetup
          onCancel={() => setSettingPin(false)}
          onDone={() => {
            setSettingPin(false);
            refresh();
          }}
        />
      )}
    </>
  );
}
