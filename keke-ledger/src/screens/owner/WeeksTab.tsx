import { CalendarPlus, CircleCheck } from 'lucide-react';
import { useState } from 'react';
import { useLedgers } from '../../data/hooks';
import { formatMonthYear, formatShort } from '../../domain/dates';
import { catchUpWeeks, type VehicleLedger, type Week } from '../../domain/ledger';
import { naira } from '../../domain/money';
import { Empty, StatusPill } from '../../ui/bits';
import { WeekLegend, WeekStrip } from '../../ui/charts';
import { TopBar } from '../TopBar';
import { VehicleChips } from './OwnerHome';
import { WeekSheet } from './WeekSheet';

type Filter = 'all' | 'unpaid' | 'confirm';

export function WeeksTab({ onCatchUp }: { onCatchUp: () => void }) {
  const ledgers = useLedgers();
  const [sel, setSel] = useState(ledgers[0]?.vehicle.id ?? '');
  const ledger = ledgers.find((l) => l.vehicle.id === sel) ?? ledgers[0];
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<{ ledger: VehicleLedger; week: Week } | null>(null);
  if (!ledger) return null;

  const weeks = [...ledger.weeks].reverse().filter((w) => {
    if (filter === 'unpaid') return w.status === 'missed' || w.status === 'partial' || (w.overdue && w.remaining > 0);
    if (filter === 'confirm') return w.status === 'awaiting' || w.pending > 0 || w.deductedPending > 0;
    return true;
  });
  const groups = new Map<string, Week[]>();
  for (const w of weeks) {
    const k = w.due.slice(0, 7);
    groups.set(k, [...(groups.get(k) ?? []), w]);
  }
  const c = ledger.counts;
  const past = catchUpWeeks(ledger).length;

  return (
    <>
      <TopBar title="Weeks" eyebrow={ledger.vehicle.name + (ledger.vehicle.plate ? ` · ${ledger.vehicle.plate}` : '')} />
      <div className="screen">
        <VehicleChips ledgers={ledgers} value={ledger.vehicle.id} onChange={setSel} allowAll={false} />

        <div className="stats" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <div className="stat">
            <span className="label">Paid</span>
            <span className="value">{c.paid}</span>
          </div>
          <div className="stat">
            <span className="label">Not paid</span>
            <span className={`value ${c.missed + c.partial ? 'bad' : ''}`}>{c.missed + c.partial}</span>
          </div>
          <div className="stat">
            <span className="label">Owed</span>
            <span className={`value ${ledger.totals.arrears > 0 ? 'bad' : ''}`}>{naira(Math.max(0, ledger.totals.arrears))}</span>
          </div>
        </div>

        {ledger.weeks.length > 1 && (
          <section className="card">
            <div className="card-head">
              <h2>Last 12 weeks</h2>
              {ledger.streak >= 2 && <span className="pill paid">{ledger.streak} on time in a row</span>}
            </div>
            <WeekStrip weeks={ledger.weeks} onPick={(w) => setOpen({ ledger, week: w })} />
            <WeekLegend />
          </section>
        )}

        {past >= 2 && (
          <button className="notice" style={{ alignItems: 'center', textAlign: 'left', cursor: 'pointer' }} onClick={onCatchUp}>
            <CalendarPlus />
            <span className="grow">
              <b>{past} past weeks have no record</b>
              <br />
              <span className="small muted">Were they paid before you started using the app? Fill them all in on one screen.</span>
            </span>
            <span className="link-btn small">Add past weeks</span>
          </button>
        )}

        <div className="chips" role="group" aria-label="Show">
          {(
            [
              ['all', 'All weeks'],
              ['unpaid', 'Not fully paid'],
              ['confirm', 'To confirm'],
            ] as [Filter, string][]
          ).map(([id, label]) => (
            <button key={id} className="chip" aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>

        {weeks.length === 0 && (
          <div className="card">
            <Empty icon={<CircleCheck />}>{filter === 'all' ? `The first week is due ${formatShort(ledger.nextDue)}.` : 'Nothing here. All good.'}</Empty>
          </div>
        )}

        {[...groups.entries()].map(([month, ws]) => (
          <section key={month} aria-label={formatMonthYear(`${month}-01`)}>
            <div className="section-title" style={{ paddingBottom: 8 }}>
              <h2>{formatMonthYear(`${month}-01`)}</h2>
              <span className="small muted num">{naira(ws.reduce((s, w) => s + w.covered, 0))} received</span>
            </div>
            <div className="card tight">
              <div className="list">
                {ws.map((w) => {
                  const inFlight = w.pending + w.deductedPending;
                  const outstanding = w.overdue && !w.waived ? w.remaining : 0;
                  return (
                    <button key={w.due} className="list-item" onClick={() => setOpen({ ledger, week: w })}>
                      <div className="grow">
                        <div className="title">{formatShort(w.due)}</div>
                        <div className="sub">
                          Week {w.number}
                          {w.waived ? ` · ${w.waiverReason || 'Excused'}` : ` · expected ${naira(w.expected)}`}
                          {outstanding > 0 ? ` · ${naira(outstanding)} outstanding` : ''}
                        </div>
                      </div>
                      <div className="amount-col">
                        {!w.waived && (
                          <span className="amount">
                            {naira(w.covered)}
                            {inFlight > 0 && <span className="small" style={{ color: 'var(--info)', fontWeight: 600 }}> +{naira(inFlight)}</span>}
                          </span>
                        )}
                        <StatusPill status={w.status} late={w.late} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        ))}
      </div>
      {open && <WeekSheet ledger={ledger} week={open.week} onClose={() => setOpen(null)} />}
    </>
  );
}
