import { Banknote, Ban, Lock, Receipt, Settings2, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { friendlyError, useReady } from '../../data/AppContext';
import { useMemberName } from '../../data/hooks';
import { describeChange } from '../../domain/audit';
import { formatFull } from '../../domain/dates';
import type { AuditEntry } from '../../domain/types';
import { Empty } from '../../ui/bits';
import { Sheet } from '../../ui/Sheet';

const ICONS: Record<string, typeof Banknote> = {
  payments: Banknote,
  expenses: Receipt,
  waivers: Ban,
  members: UserRound,
};

const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Every change to the books, who made it and when. Nobody can edit or delete these. */
export function HistorySheet({ onClose }: { onClose: () => void }) {
  const { backend, snapshot, me } = useReady();
  const nameOf = useMemberName();
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    backend.auditLog(snapshot.business.id).then(setEntries, (e) => setError(friendlyError(e)));
  }, [backend, snapshot.business.id]);

  const who = (id: string | null) => (id === me.id ? 'You' : id ? nameOf(id) : 'Someone');
  const days = new Map<string, AuditEntry[]>();
  for (const e of entries ?? []) {
    const d = new Date(e.at);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    days.set(key, [...(days.get(key) ?? []), e]);
  }

  return (
    <Sheet
      title="History of changes"
      sub={
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <Lock size={14} /> Every change is kept. Nobody can edit or delete these.
        </span>
      }
      onClose={onClose}
    >
      {error && <p className="form-error">{error}</p>}
      {!entries && !error && <p className="muted">Loading…</p>}
      {entries?.length === 0 && <Empty icon={<Lock />}>Changes will show here as you and your manager use the app.</Empty>}
      {[...days.entries()].map(([day, list]) => (
        <div key={day} className="history-day">
          <div className="section-label">{formatFull(day)}</div>
          <div className="list">
            {list.map((e) => {
              const Icon = ICONS[e.table] ?? Settings2;
              return (
                <div key={e.id} className="list-item">
                  <div className={`icon-badge ${e.action === 'delete' ? 'bad' : e.action === 'insert' ? 'good' : ''}`}>
                    <Icon />
                  </div>
                  <div className="grow">
                    <div style={{ fontWeight: 600 }}>{describeChange(e, who)}</div>
                    <div className="sub">{time.format(new Date(e.at))}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </Sheet>
  );
}
