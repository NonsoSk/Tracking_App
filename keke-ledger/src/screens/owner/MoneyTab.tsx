import { Plus, Receipt } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useReady } from '../../data/AppContext';
import { useLedgers, useMemberName } from '../../data/hooks';
import { formatMonthYear, formatShort } from '../../domain/dates';
import { expensesByCategory } from '../../domain/ledger';
import { naira } from '../../domain/money';
import type { Expense } from '../../domain/types';
import { CATEGORIES, Empty, Money } from '../../ui/bits';
import { ExpenseSheet } from '../ExpenseSheet';
import { TopBar } from '../TopBar';
import { VehicleChips } from './OwnerHome';

/** Spending: totals by category, things to approve, and every expense by month. */
export function MoneyTab() {
  const { snapshot } = useReady();
  const nameOf = useMemberName();
  const ledgers = useLedgers();
  const [sel, setSel] = useState('all');
  const [open, setOpen] = useState<Expense | 'new' | null>(null);
  const ids = useMemo(
    () => new Set(sel === 'all' ? ledgers.map((l) => l.vehicle.id) : [sel]),
    [sel, ledgers],
  );
  const expenses = snapshot.expenses.filter((e) => ids.has(e.vehicleId)).sort((a, b) => (a.spentOn < b.spentOn ? 1 : -1));
  const byCat = expensesByCategory(snapshot.expenses, ids);
  const total = byCat.reduce((s, c) => s + c.amount, 0);
  const pending = expenses.filter((e) => e.status === 'pending');
  const groups = new Map<string, Expense[]>();
  for (const e of expenses.filter((x) => x.status !== 'pending')) {
    const k = e.spentOn.slice(0, 7);
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }

  const row = (e: Expense) => {
    const { Icon, label } = CATEGORIES[e.category];
    return (
      <button key={e.id} className="list-item" onClick={() => setOpen(e)}>
        <div className={`icon-badge ${e.status === 'pending' ? 'keke' : ''}`}>
          <Icon />
        </div>
        <div className="grow">
          <div className="title">{e.note || label}</div>
          <div className="sub">
            {formatShort(e.spentOn)}
            {e.recordedBy !== snapshot.members.find((m) => m.role === 'owner')?.id ? ` · by ${nameOf(e.recordedBy)}` : ''}
            {e.deductedFromWeek ? ' · from weekly money' : ''}
            {e.status === 'rejected' ? ' · rejected' : ''}
          </div>
        </div>
        <span className="amount" style={e.status === 'rejected' ? { textDecoration: 'line-through', color: 'var(--ink-3)' } : undefined}>
          <Money value={e.amount} />
        </span>
      </button>
    );
  };

  return (
    <>
      <TopBar
        title="Spending"
        eyebrow="Repairs, tyres, papers and more"
        right={
          <button className="btn btn-primary btn-sm" onClick={() => setOpen('new')}>
            <Plus /> Add
          </button>
        }
      />
      <div className="screen">
        <VehicleChips ledgers={ledgers} value={sel} onChange={setSel} />
        <section className="card">
          <div className="card-head">
            <div>
              <div className="small muted">Spent so far</div>
              <div className="hero-amount" style={{ fontSize: 34 }}>
                {naira(total)}
              </div>
            </div>
          </div>
          {byCat.length === 0 ? (
            <Empty icon={<Receipt />}>No spending yet. Tap Add when you pay for a repair, tyres or papers.</Empty>
          ) : (
            <div className="list" style={{ gap: 12 }}>
              {byCat.map(({ category, amount }) => {
                const { Icon, label } = CATEGORIES[category];
                return (
                  <div key={category} className="cat-row">
                    <Icon size={20} />
                    <div>
                      <div className="small" style={{ fontWeight: 600 }}>
                        {label}
                      </div>
                      <div className="track">
                        <i style={{ width: `${(amount / total) * 100}%` }} />
                      </div>
                    </div>
                    <span className="num small" style={{ fontWeight: 700 }}>
                      {naira(amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {pending.length > 0 && (
          <section className="card attention">
            <div className="card-head">
              <h2>To approve</h2>
              <span className="count">{pending.length}</span>
            </div>
            <div className="list">{pending.map(row)}</div>
          </section>
        )}

        {[...groups.entries()].map(([month, list]) => (
          <section key={month} className="card">
            <div className="card-head">
              <h2>{formatMonthYear(`${month}-01`)}</h2>
              <span className="small muted num">
                {naira(list.filter((e) => e.status === 'approved').reduce((s, e) => s + e.amount, 0))}
              </span>
            </div>
            <div className="list">{list.map(row)}</div>
          </section>
        ))}
      </div>
      {open && <ExpenseSheet ledgers={sel === 'all' ? ledgers : ledgers.filter((l) => l.vehicle.id === sel)} existing={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </>
  );
}
