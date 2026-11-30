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

        {/* Cumulative recovery: actual money kept so far */}
        <section className="card" aria-label="Recovery">
          <div>
            <div className="summary-label">{p.recovered ? 'Profit so far' : 'Recovered so far'}</div>
            <div className="summary-amount">
              {p.recovered ? naira(p.profit) : naira(Math.max(0, p.net))}
              {!p.recovered && p.investment > 0 && <span className="of"> of {naira(p.investment)}</span>}
            </div>
          </div>
          {p.investment > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="progress">
                <i className={`fill${p.recovered ? ' done' : ''}`} style={{ width: `${Math.min(100, pct)}%` }} />
              </div>
              <div className="progress-meta">
                <span>{Math.min(100, pct)}% recovered</span>
                <span>{p.recovered ? 'Fully paid back' : `${naira(p.remaining)} to go`}</span>
              </div>
            </div>
          )}
          {(p.recovered || p.investment === 0 || !p.breakEvenDate) && (
            <p className="small" style={{ color: 'var(--ink-2)' }}>
              {p.recovered
                ? `The keke paid for itself${p.recoveredOn ? ` in the week of ${formatFull(p.recoveredOn)}` : ''}. Everything it makes now is profit.`
                : p.investment === 0
                  ? 'Add what the keke cost in Settings to see when it pays for itself.'
                  : 'Spending is higher than income right now, so there’s no payback date yet.'}
            </p>
          )}
        </section>

        {/* Current results */}
        <div className="section-title">
          <h2>Performance</h2>
        </div>
        <div className="stats">
          <div className="stat">
            <span className="label">Kept per week</span>
            <span className="value">{naira(p.pace)}</span>
          </div>
          <div className="stat">
            <span className="label">Yearly return</span>
            <span className="value">{p.annualReturn === null ? '—' : `${Math.round(p.annualReturn * 100)}%`}</span>
          </div>
          <div className="stat">
            <span className="label">Weeks paid</span>
            <span className="value">
              {paidWeeks}
              <span className="muted small" style={{ fontWeight: 500 }}>
                {' '}
                of {settledWeeks}
              </span>
            </span>
          </div>
          <div className="stat">
            <span className="label">Paid on time</span>
            <span className="value">{paidWeeks ? `${Math.round((onTime / paidWeeks) * 100)}%` : '—'}</span>
          </div>
        </div>

        {/* Projection: clearly an estimate */}
        {!p.recovered && (single || p.breakEvenDate) && (
          <>
            <div className="section-title">
              <h2>Payback projection</h2>
              <span className="pill estimate">Estimate</span>
            </div>
            <section className="card">
              {p.breakEvenDate && (
                <p style={{ color: 'var(--ink-2)', fontSize: '0.9375rem' }}>
                  At the pace of recent weeks, fully recovered by <b style={{ color: 'var(--ink)' }}>{formatMonthYear(p.breakEvenDate)}</b>, in{' '}
                  {formatDuration(p.weeksLeft!)}.
                  {p.paceBasis === 'plan' ? ' Based on the weekly amount until the first weeks are paid.' : ''}
                </p>
              )}
              {single && (
                <dl className="details">
                  <div>
                    <dt>First payment</dt>
                    <dd>{p.startDate ? formatFull(p.startDate) : '—'}</dd>
                  </div>
                  <div>
                    <dt>Payback if every week is paid</dt>
                    <dd>{p.plannedBreakEven ? formatMonthYear(p.plannedBreakEven) : '—'}</dd>
                  </div>
                  <div>
                    <dt>Expected payback</dt>
                    <dd>{p.breakEvenDate ? formatMonthYear(p.breakEvenDate) : '—'}</dd>
                  </div>
                  {behindPlan !== null && behindPlan > 0 && (
                    <div>
                      <dt>Delay from missed weeks and spending</dt>
                      <dd style={{ color: 'var(--neg)' }}>{formatDuration(behindPlan)}</dd>
                    </div>
                  )}
                </dl>
              )}
              <p className="small muted">Projections change with each week’s payments and spending.</p>
            </section>
          </>
        )}
        {p.recovered && single && (
          <section className="card tight">
            <dl className="details">
              <div>
                <dt>First payment</dt>
                <dd>{p.startDate ? formatFull(p.startDate) : '—'}</dd>
              </div>
              <div>
                <dt>Paid back in</dt>
                <dd>{p.recoveredOn ? formatMonthYear(p.recoveredOn) : '—'}</dd>
              </div>
            </dl>
          </section>
        )}

        {single && (cumulative.length > 1 || single.weeklyNet.length > 1) && (
          <div className="section-title">
            <h2>History</h2>
          </div>
        )}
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
          <>
            <div className="section-title">
              <h2>Monthly statement</h2>
            </div>
            <section className="card">
              <div className="table-wrap">
                <table className="months">
                  <thead>
                    <tr>
                      <th scope="col">Month</th>
                      <th scope="col">Received</th>
                      <th scope="col">Expenses</th>
                      <th scope="col">Kept</th>
                    </tr>
                  </thead>
                  <tbody>
                    {months.map((m) => (
                      <tr key={m.month}>
                        <td>{formatMonthYear(`${m.month}-01`)}</td>
                        <td>{nairaShort(m.income)}</td>
                        <td>{m.expenses ? nairaShort(m.expenses) : '—'}</td>
                        <td className={m.net >= 0 ? '' : 'neg'}>
                          <b>{nairaShort(m.net)}</b>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </>
  );
}
