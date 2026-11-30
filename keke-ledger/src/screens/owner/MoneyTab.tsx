import { Hourglass, Plus, Receipt, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useReady } from '../../data/AppContext';
import { useLedgers, useMemberName } from '../../data/hooks';
import { formatMonthYear, formatShort } from '../../domain/dates';
import { expensesByCategory } from '../../domain/ledger';
import { naira } from '../../domain/money';
import type { Expense } from '../../domain/types';
import { CATEGORIES, Empty, Money } from '../../ui/bits';
import { ReceiptThumb } from '../../ui/Receipt';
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

  const ownerId = snapshot.members.find((m) => m.role === 'owner')?.id;
  const row = (e: Expense) => {
    const { Icon, label } = CATEGORIES[e.category];
    const rejected = e.status === 'rejected';
    return (
      <button key={e.id} className="list-item" onClick={() => setOpen(e)}>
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
            {formatShort(e.spentOn)} · {label}
            {e.recordedBy !== ownerId ? ` · by ${nameOf(e.recordedBy)}` : ''}
            {e.deductedFromWeek ? ' · from weekly money' : ''}
          </div>
        </div>
        <div className="amount-col">
          <span className="amount" style={rejected ? { textDecoration: 'line-through', color: 'var(--ink-3)' } : undefined}>
            −<Money value={e.amount} />
          </span>
          {e.status === 'pending' && (
            <span className="pill awaiting">
              <Hourglass /> To approve
            </span>
          )}
          {rejected && (
            <span className="pill missed">
              <X /> Rejected
            </span>
          )}
        </div>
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
          <div>
            <div className="summary-label">Spent so far</div>
            <div className="summary-amount">{naira(total)}</div>
          </div>
          {byCat.length === 0 ? (
            <Empty icon={<Receipt />}>No spending yet. Tap Add when you pay for a repair, tyres or papers.</Empty>
          ) : (
            <div className="list" style={{ gap: 14, borderTop: '1px solid var(--line-2)', paddingTop: 14 }}>
              {byCat.map(({ category, amount }) => {
                const { Icon, label } = CATEGORIES[category];
                return (
                  <div key={category} className="cat-row">
                    <Icon size={20} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.9375rem', color: 'var(--ink)' }}>{label}</div>
                      <div className="track">
                        <i style={{ width: `${(amount / total) * 100}%` }} />
                      </div>
                    </div>
                    <span className="num" style={{ fontWeight: 650, color: 'var(--ink)' }}>
                      {naira(amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {pending.length > 0 && (
          <section aria-label="To approve">
            <div className="section-title" style={{ paddingBottom: 8 }}>
              <h2>To approve</h2>
              <span className="count">{pending.length}</span>
            </div>
            <div className="card tight">
              <div className="list">{pending.map(row)}</div>
            </div>
          </section>
        )}

        {[...groups.entries()].map(([month, list]) => (
          <section key={month} aria-label={formatMonthYear(`${month}-01`)}>
            <div className="section-title" style={{ paddingBottom: 8 }}>
              <h2>{formatMonthYear(`${month}-01`)}</h2>
              <span className="small muted num">{naira(list.filter((e) => e.status === 'approved').reduce((s, e) => s + e.amount, 0))} spent</span>
            </div>
            <div className="card tight">
              <div className="list">{list.map(row)}</div>
            </div>
          </section>
        ))}
      </div>
      {open && <ExpenseSheet ledgers={sel === 'all' ? ledgers : ledgers.filter((l) => l.vehicle.id === sel)} existing={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </>
  );
}
