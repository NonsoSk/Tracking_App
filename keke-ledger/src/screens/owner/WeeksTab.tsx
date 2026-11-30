import { Ban, CircleCheck, CircleX, Clock, Hourglass, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useLedgers } from '../../data/hooks';
import { formatMonthYear, formatShort } from '../../domain/dates';
import { catchUpWeeks, type VehicleLedger, type Week, type WeekStatus } from '../../domain/ledger';
import { naira, nairaShort } from '../../domain/money';
import { Empty, Money, StatusPill } from '../../ui/bits';
import { WeekStrip } from '../../ui/charts';
import { TopBar } from '../TopBar';
import { VehicleChips } from './OwnerHome';
import { WeekSheet } from './WeekSheet';

const ICON: Record<WeekStatus, { Icon: typeof Clock; tone: string }> = {
  paid: { Icon: CircleCheck, tone: 'good' },
  awaiting: { Icon: Hourglass, tone: 'wait' },
  partial: { Icon: TriangleAlert, tone: 'warn' },
  missed: { Icon: CircleX, tone: 'bad' },
  due: { Icon: Clock, tone: 'keke' },
  waived: { Icon: Ban, tone: '' },
  upcoming: { Icon: Clock, tone: '' },
};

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

  return (
    <>
      <TopBar title="Weeks" eyebrow={ledger.vehicle.name + (ledger.vehicle.plate ? ` · ${ledger.vehicle.plate}` : '')} />
      <div className="screen">
        <VehicleChips ledgers={ledgers} value={ledger.vehicle.id} onChange={setSel} allowAll={false} />
        {catchUpWeeks(ledger).length >= 2 && (
          <button className="card attention" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={onCatchUp}>
            <b>{catchUpWeeks(ledger).length} past weeks have no record</b>
            <span className="small">Were they paid before you started using the app? Fill them all in on one screen.</span>
            <span className="btn btn-sm btn-dark" style={{ alignSelf: 'flex-start' }}>
              Add past weeks
            </span>
          </button>
        )}
        <div className="stats" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <div className="stat">
            <span className="label">Paid</span>
            <span className="value good">{c.paid}</span>
          </div>
          <div className="stat">
            <span className="label">Not paid</span>
            <span className={`value ${c.missed + c.partial ? 'bad' : ''}`}>{c.missed + c.partial}</span>
          </div>
          <div className="stat">
            <span className="label">Owed</span>
            <span className={`value ${ledger.totals.arrears > 0 ? 'bad' : ''}`}>{nairaShort(Math.max(0, ledger.totals.arrears))}</span>
          </div>
        </div>
        {ledger.weeks.length > 1 && (
          <section className="card">
            <div className="card-head">
              <h2>Last 12 weeks</h2>
              {ledger.streak >= 2 && <span className="pill paid">{ledger.streak} on time in a row</span>}
            </div>
            <WeekStrip weeks={ledger.weeks} onPick={(w) => setOpen({ ledger, week: w })} />
            <div className="legend">
              <span>
                <i style={{ background: 'var(--pos)' }} /> Paid
              </span>
              <span>
                <i style={{ background: 'var(--info)' }} /> To confirm
              </span>
              <span>
                <i style={{ background: 'var(--warn)' }} /> Part / late
              </span>
              <span>
                <i style={{ background: 'var(--neg)' }} /> Not paid
              </span>
            </div>
          </section>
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
          <section key={month} className="card">
            <div className="card-head">
              <h2>{formatMonthYear(`${month}-01`)}</h2>
              <span className="small muted num">
                {naira(ws.reduce((s, w) => s + w.covered, 0))} in
              </span>
            </div>
            <div className="list">
              {ws.map((w) => {
                const { Icon, tone } = ICON[w.status];
                return (
                  <button key={w.due} className="list-item" onClick={() => setOpen({ ledger, week: w })}>
                    <div className={`icon-badge ${tone}`}>
                      <Icon />
                    </div>
                    <div className="grow">
                      <div className="title">
                        {formatShort(w.due)} <span className="muted small">· week {w.number}</span>
                      </div>
                      <div className="sub">
                        {w.waived ? (
                          w.waiverReason || 'Excused'
                        ) : (
                          <>
                            <Money value={w.covered} /> of {naira(w.expected)}
                            {w.pending + w.deductedPending > 0 ? ` · ${naira(w.pending + w.deductedPending)} to confirm` : ''}
                          </>
                        )}
                      </div>
                    </div>
                    <StatusPill status={w.status} late={w.late} />
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      {open && <WeekSheet ledger={ledger} week={open.week} onClose={() => setOpen(null)} />}
    </>
  );
}
