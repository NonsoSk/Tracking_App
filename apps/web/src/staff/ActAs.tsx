import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, ShieldCheck, UserRoundSearch } from 'lucide-react';
import { useAuth } from '@/app/auth';
import { startActingAs } from '@/app/actAs';
import { api } from '@/lib/api';
import { describeError, toAppError } from '@/lib/errors';
import { formatPhone } from '@/lib/phone';
import type { UserRow } from '@/lib/types';
import { Avatar, Banner, Button, Card, EmptyState, ErrorState, Field, SearchInput, Select, Skeleton } from '@/design/ui';
import { PageTitle } from './shell';

/** The kinds of people the Super Admin can view the app as. */
const CATEGORIES: { value: string; label: string; kind: 'staff' | 'members' }[] = [
  { value: 'community_member', label: 'Community member', kind: 'members' },
  { value: 'officer', label: 'Officer in Charge', kind: 'staff' },
  { value: 'supervisor', label: 'Supervisor', kind: 'staff' },
  { value: 'cr_staff', label: 'Community Relations Staff', kind: 'staff' },
  { value: 'viewer', label: 'Viewer (community leader)', kind: 'staff' },
  { value: 'data_entry', label: 'Data Entry Officer', kind: 'staff' },
];

/** Super Admin: see the app exactly as someone else does (view-only). */
export function ActAs() {
  const { userId } = useAuth();
  const [category, setCategory] = useState('community_member');
  const [q, setQ] = useState('');
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cat = CATEGORIES.find((c) => c.value === category)!;
  const people = useQuery({ queryKey: ['act-as-people', cat.kind, q], queryFn: () => api.users({ kind: cat.kind, q }) });
  const list = (people.data ?? []).filter((u) =>
    u.id !== userId && !u.roles.includes('super_admin') && (cat.kind === 'members' || u.roles.includes(category)));

  const open = async (u: UserRow) => {
    setOpening(u.id); setError(null);
    try { await startActingAs(u.id); }                        // reloads into their view
    catch (e) { setError(describeError(e)); setOpening(null); }
  };

  return (
    <div className="max-w-3xl">
      <PageTitle eyebrow="Super Administrator" title="Act as"
        subtitle="See the portal exactly as someone else does: their screens, their grievances and their communities. Nothing can be changed while you act as someone." />
      <Card className="p-5">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,240px)_1fr] sm:items-end">
          <Field label="Kind of user" htmlFor="actas-cat">
            <Select id="actas-cat" value={category} onChange={(e) => { setCategory(e.target.value); setQ(''); }}>
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Select>
          </Field>
          <SearchInput aria-label="Search people" placeholder={cat.kind === 'members' ? 'Search name or phone' : 'Search name or email'}
            value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <p className="mt-3 flex items-start gap-2 text-sm text-ink-500"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" aria-hidden />
          View-only: you can open every screen they can, but you cannot send, reply, resolve or change anything in their name. Starting and leaving are recorded in the audit log.</p>
      </Card>

      {error && <div className="mt-4"><Banner tone="warning">{error}</Banner></div>}

      <div className="mt-4">
        {people.isLoading ? <Skeleton className="h-48" />
          : people.isError ? <ErrorState message={toAppError(people.error).message} onRetry={() => people.refetch()} />
          : list.length === 0 ? <EmptyState icon={UserRoundSearch} title={`No ${cat.label.toLowerCase()} found`} body={q ? 'Try another name.' : 'There is nobody in this category yet.'} />
          : (
            <ul className="grid gap-3 md:grid-cols-2">
              {list.slice(0, 60).map((u) => (
                <li key={u.id} className="flex items-center gap-3 rounded-2xl bg-surface p-4 shadow-card">
                  <Avatar name={u.full_name} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-extrabold">{u.full_name}</p>
                    <p className="truncate text-sm text-ink-500">{[u.job_title ?? u.community, u.email?.endsWith('iplgrievance.app') ? formatPhone(u.phone) : u.email ?? formatPhone(u.phone)].filter(Boolean).join(' · ')}</p>
                  </div>
                  <Button size="sm" icon={Eye} loading={opening === u.id} disabled={!u.is_active || (!!opening && opening !== u.id)}
                    onClick={() => open(u)} aria-label={`Act as ${u.full_name}`}>{u.is_active ? 'Act as' : 'Disabled'}</Button>
                </li>
              ))}
            </ul>
          )}
        {list.length > 60 && <p className="mt-3 text-center text-sm text-ink-500">Showing 60. Search to find someone else.</p>}
      </div>
    </div>
  );
}
