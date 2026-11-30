import { useMemo, useState } from 'react';
import { useReady } from '../../data/AppContext';
import { useLedgers } from '../../data/hooks';
import { daysBetween, formatDuration, formatFull, formatMonthShort, formatMonthYear } from '../../domain/dates';
import { buildPayback, monthlySummary } from '../../domain/ledger';
import { naira, nairaShort } from '../../domain/money';
import { PaybackChart, ProgressRing } from '../../ui/charts';
import { TopBar } from '../TopBar';
import { VehicleChips } from './OwnerHome';

/** Is the keke paying for itself, and when will it be fully paid back? */
export function ProfitTab() {
  const { snapshot, today } = useReady();
  const ledgers = useLedgers();
  const [sel, setSel] = useState('all');
  const active = sel === 'all' ? ledgers : ledgers.filter((l) => l.vehicle.id === sel);
  const p = useMemo(() => buildPayback(active, today), [active, today]);
  const months = useMemo(() => monthlySummary(active, snapshot.expenses), [active, snapshot.expenses]);
  const single = active.length === 1 ? active[0] : null;

  const cumulative = useMemo(() => {
    if (!single) return [];
    let run = 0;
    return single.weeklyNet.filter((w) => w.settled || w.net !== 0).map((w) => ({ due: w.due, cumulative: (run += w.net) }));
  }, [single]);

  const settledWeeks = active.reduce((s, l) => s + l.weeks.filter((w) => w.overdue || w.status === 'paid').length, 0);
  const paidWeeks = active.reduce((s, l) => s + l.counts.paid, 0);
  const onTime = active.reduce((s, l) => s + l.counts.paid - l.counts.late, 0);
  const behindPlan =
    p.plannedBreakEven && p.breakEvenDate ? Math.round(daysBetween(p.plannedBreakEven, p.breakEvenDate) / 7) : null;

  return (
    <>
      <TopBar title="Profit" eyebrow="Is the keke paying for itself?" />
      <div className="screen">
        <VehicleChips ledgers={ledgers} value={sel} onChange={setSel} />

        <section className="hero">
          <div className="payback">
            <div style={{ background: 'var(--surface)', borderRadius: '50%', padding: 4 }}>
              <ProgressRing value={p.progress} size={120} />
            </div>
            <div className="text">
              <span className="eyebrow">{p.recovered ? 'In profit' : 'Paid back'}</span>
              <span className="hero-amount" style={{ fontSize: 34 }}>
                {p.recovered ? naira(p.profit) : nairaShort(Math.max(0, p.net))}
              </span>
              <span className="hero-sub">
                {p.recovered
                  ? `profit on top of the ${nairaShort(p.investment)} the keke cost`
                  : `of the ${nairaShort(p.investment)} you spent. ${nairaShort(p.remaining)} to go.`}
              </span>
            </div>
          </div>
          <div className="hero-divider" />
          <p style={{ fontSize: 16 }}>
            {p.recovered ? (
              <>
                The keke paid for itself{p.recoveredOn ? ` in the week of ${formatFull(p.recoveredOn)}` : ''}. Everything it makes now is profit.
              </>
            ) : p.breakEvenDate ? (
              <>
                At the pace of the last few weeks, you’ll have your money back by <b style={{ color: 'var(--keke)' }}>{formatMonthYear(p.breakEvenDate)}</b>, in{' '}
                {formatDuration(p.weeksLeft!)}.
              </>
            ) : p.investment === 0 ? (
              <>Add what the keke cost in Settings to see when it pays for itself.</>
            ) : (
              <>Spending is higher than income right now, so there’s no payback date yet.</>
            )}
          </p>
          {p.paceBasis === 'plan' && !p.recovered && (
            <p className="hero-sub">This is based on the weekly amount until the first weeks are paid.</p>
          )}
        </section>

        {single && (
          <div className="timeline">
            <div>
              <span className="muted">Started</span>
              <b>{p.startDate ? formatFull(p.startDate) : '—'}</b>
            </div>
            <div>
              <span className="muted">If every week was paid</span>
              <b>{p.plannedBreakEven ? `${formatMonthShort(p.plannedBreakEven)} ${p.plannedBreakEven.slice(0, 4)}` : '—'}</b>
            </div>
            <div>
              <span className="muted">{p.recovered ? 'Paid back' : 'Expected now'}</span>
              <b>
                {p.recovered && p.recoveredOn
                  ? `${formatMonthShort(p.recoveredOn)} ${p.recoveredOn.slice(0, 4)}`
                  : p.breakEvenDate
                    ? `${formatMonthShort(p.breakEvenDate)} ${p.breakEvenDate.slice(0, 4)}`
                    : '—'}
              </b>
            </div>
          </div>
        )}
        {behindPlan !== null && behindPlan > 0 && !p.recovered && (
          <p className="small muted" style={{ padding: '0 4px' }}>
            Missed weeks and spending have pushed payback back by {formatDuration(behindPlan)}.
          </p>
        )}

        {single && cumulative.length > 1 && (
          <section className="card">
            <div className="card-head">
              <h2>Money kept so far</h2>
            </div>
            <PaybackChart points={cumulative} target={single.vehicle.purchaseCost} />
          </section>
        )}

        <div className="stats">
          <div className="stat">
            <span className="label">Kept per week</span>
            <span className="value">{nairaShort(p.pace)}</span>
          </div>
          <div className="stat">
            <span className="label">Yearly return</span>
            <span className="value">{p.annualReturn === null ? '—' : `${Math.round(p.annualReturn * 100)}%`}</span>
          </div>
          <div className="stat">
            <span className="label">Weeks paid</span>
            <span className="value">
              {paidWeeks}
              <span className="muted small"> / {settledWeeks}</span>
            </span>
          </div>
          <div className="stat">
            <span className="label">Paid on time</span>
            <span className="value">{paidWeeks ? `${Math.round((onTime / paidWeeks) * 100)}%` : '—'}</span>
          </div>
        </div>

        {months.length > 0 && (
          <section className="card">
            <div className="card-head">
              <h2>Month by month</h2>
            </div>
            <div className="table-wrap">
              <table className="months">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>In</th>
                    <th>Spent</th>
                    <th>Kept</th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((m) => (
                    <tr key={m.month}>
                      <td>{formatMonthYear(`${m.month}-01`)}</td>
                      <td>{nairaShort(m.income)}</td>
                      <td>{m.expenses ? nairaShort(m.expenses) : '—'}</td>
                      <td className={m.net >= 0 ? 'pos' : 'neg'}>
                        <b>{nairaShort(m.net)}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
