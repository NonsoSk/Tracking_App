import { formatShort } from './dates';
import { naira } from './money';
import type { AuditEntry } from './types';

type Row = Record<string, unknown>;

const amountOf = (r: Row | null) => (typeof r?.amount === 'number' ? naira(r.amount) : '');
const weekOf = (r: Row | null) => (typeof r?.weekDue === 'string' ? ` for the week due ${formatShort(r.weekDue)}` : '');
const latestRate = (r: Row | null) => {
  const rates = r?.rates as { amount: number }[] | undefined;
  return rates?.length ? naira(rates[rates.length - 1].amount) : '';
};

/** Turns one recorded change into a plain sentence, e.g. "Musa recorded ₦60,000 for the week due Sat 5 Dec". */
export function describeChange(e: AuditEntry, nameOf: (memberId: string | null) => string): string {
  const who = nameOf(e.actorMemberId);
  const b = e.before;
  const a = e.after;
  const row = a ?? b;
  switch (e.table) {
    case 'payments':
      if (e.action === 'insert') return `${who} recorded ${amountOf(a)}${weekOf(a)}`;
      if (e.action === 'delete') return `${who} deleted a payment of ${amountOf(b)}${weekOf(b)}`;
      if (b?.status !== a?.status) {
        if (a?.status === 'confirmed') return `${who} confirmed ${amountOf(a)}${weekOf(a)}`;
        if (a?.status === 'rejected') return `${who} marked ${amountOf(a)} as not received`;
        return `${who} set ${amountOf(a)} back to waiting`;
      }
      if (!b?.sharedAt && a?.sharedAt) return `${who} sent the receipt for ${amountOf(a)} on WhatsApp`;
      if (b?.amount !== a?.amount) return `${who} changed a payment from ${amountOf(b)} to ${amountOf(a)}`;
      if (b?.receipt !== a?.receipt) return `${who} ${a?.receipt ? 'added' : 'removed'} a receipt photo on ${amountOf(a)}`;
      return `${who} edited a payment of ${amountOf(a)}`;
    case 'expenses':
      if (e.action === 'insert') return `${who} added an expense of ${amountOf(a)}`;
      if (e.action === 'delete') return `${who} deleted an expense of ${amountOf(b)}`;
      if (b?.status !== a?.status) return `${who} ${a?.status === 'approved' ? 'approved' : a?.status === 'rejected' ? 'rejected' : 'reopened'} an expense of ${amountOf(a)}`;
      if (b?.amount !== a?.amount) return `${who} changed an expense from ${amountOf(b)} to ${amountOf(a)}`;
      return `${who} edited an expense of ${amountOf(a)}`;
    case 'waivers':
      return e.action === 'delete' ? `${who} removed the excuse${weekOf(b)}` : `${who} excused the week due ${formatShort(String(row?.weekDue ?? ''))}`;
    case 'vehicles':
      if (e.action === 'insert') return `${who} added ${String(a?.name ?? 'a keke')}`;
      if (e.action === 'delete') return `${who} deleted ${String(b?.name ?? 'a keke')}`;
      if (!b?.archived && a?.archived) return `${who} removed ${String(a?.name)}`;
      if (JSON.stringify(b?.rates) !== JSON.stringify(a?.rates)) return `${who} changed the weekly amount to ${latestRate(a)}`;
      return `${who} edited ${String(a?.name ?? 'a keke')}`;
    case 'vehicle_costs':
      return `${who} changed what the keke cost`;
    case 'members':
      if (e.action === 'insert') return `${who} added ${String(a?.name)}`;
      if (e.action === 'delete') return `${who} removed ${String(b?.name)}`;
      if (!b?.userId && a?.userId) return `${String(a?.name)} joined on a phone`;
      if (b?.userId && !a?.userId) return `${String(a?.name)}’s phone was signed out`;
      return `${who} edited ${String(a?.name)}’s details`;
    case 'businesses':
      return `${who} edited the business details`;
    default:
      return `${who} made a change`;
  }
}
