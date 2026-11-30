import { useMemo, useState } from 'react';
import { useReady } from '../../data/AppContext';
import { useLedgers } from '../../data/hooks';
import { daysBetween, formatDuration, formatFull, formatMonthYear } from '../../domain/dates';
import { buildPayback, monthlySummary } from '../../domain/ledger';
import { naira, nairaShort } from '../../domain/money';
import { PaybackChart, WeeklyBars } from '../../ui/charts';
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
  const behindPlan = p.plannedBreakEven && p.breakEvenDate ? Math.round(daysBetween(p.plannedBreakEven, p.breakEvenDate) / 7) : null;
  const pct = Math.round(Math.max(0, p.progress) * 100);

  return (
    <>
      <TopBar title="Profit" eyebrow="Payback and performance" />
      <div className="screen">
        <VehicleChips ledgers={ledgers} value={sel} onChange={setSel} />

        <section className="card">
          <div>
            <div className="summary-label">{p.recovered ? 'Profit so far' : 'Recovered so far'}</div>
            <div className="summary-amount">
              {p.recovered ? naira(p.profit) : naira(Math.max(0, p.net))}
              {!p.recovered && p.investment > 0 && <span className="of"> of {naira(p.investment)}</span>}
            </div>
          </div>
          {p.investment > 0 && (
            <>
              <div className="progress">
                <i className={`fill${p.recovered ? ' done' : ''}`} style={{ width: `${Math.min(100, pct)}%` }} />
              </div>
              <div className="progress-meta">
                <span>{Math.min(100, pct)}% recovered</span>
                <span>{p.recovered ? 'Fully paid back' : `${naira(p.remaining)} to go`}</span>
              </div>
            </>
          )}
          <p className="small" style={{ color: 'var(--ink-2)' }}>
            {p.recovered
              ? `The keke paid for itself${p.recoveredOn ? ` in the week of ${formatFull(p.recoveredOn)}` : ''}. Everything it makes now is profit.`
              : p.breakEvenDate
                ? `At the pace of recent weeks, fully recovered by ${formatMonthYear(p.breakEvenDate)}, in ${formatDuration(p.weeksLeft!)}.`
                : p.investment === 0
                  ? 'Add what the keke cost in Settings to see when it pays for itself.'
                  : 'Spending is higher than income right now, so there’s no payback date yet.'}
            {p.paceBasis === 'plan' && !p.recovered ? ' Based on the weekly amount until the first weeks are paid.' : ''}
          </p>
        </section>

        {single && (
          <section className="card tight">
            <dl className="details" style={{ margin: 0 }}>
              <div>
                <dt>First payment</dt>
                <dd>{p.startDate ? formatFull(p.startDate) : '—'}</dd>
              </div>
              <div>
                <dt>Payback if every week is paid</dt>
                <dd>{p.plannedBreakEven ? formatMonthYear(p.plannedBreakEven) : '—'}</dd>
              </div>
              <div>
                <dt>{p.recovered ? 'Paid back in' : 'Expected payback'}</dt>
                <dd>
                  {p.recovered && p.recoveredOn ? formatMonthYear(p.recoveredOn) : p.breakEvenDate ? formatMonthYear(p.breakEvenDate) : '—'}
                </dd>
              </div>
              {behindPlan !== null && behindPlan > 0 && !p.recovered && (
                <div>
                  <dt>Delay from missed weeks and spending</dt>
                  <dd style={{ color: 'var(--neg)' }}>{formatDuration(behindPlan)}</dd>
                </div>
              )}
            </dl>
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

        {single && cumulative.length > 1 && (
          <section className="card">
            <div className="card-head">
              <h2>Recovered over time</h2>
            </div>
            <PaybackChart points={cumulative} target={single.vehicle.purchaseCost} />
          </section>
        )}

        {single && single.weeklyNet.length > 1 && (
          <section className="card">
            <div className="card-head">
              <h2>Kept each week</h2>
              <span className="small muted">after expenses</span>
            </div>
            <WeeklyBars points={single.weeklyNet} />
          </section>
        )}

        {months.length > 0 && (
          <section className="card">
            <div className="card-head">
              <h2>Monthly statement</h2>
            </div>
            <div className="table-wrap">
              <table className="months">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Received</th>
                    <th>Expenses</th>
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
