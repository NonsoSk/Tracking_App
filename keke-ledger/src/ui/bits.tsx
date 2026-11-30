import {
  Ban,
  CircleCheck,
  CircleX,
  Clock,
  Disc,
  Droplet,
  Ellipsis,
  FileText,
  Hourglass,
  ShieldCheck,
  Ticket,
  TriangleAlert,
  Wrench,
} from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';
import type { WeekStatus } from '../domain/ledger';
import { naira } from '../domain/money';
import type { ExpenseCategory } from '../domain/types';

export function Money({ value, className }: { value: number; className?: string }) {
  return <span className={`num ${className ?? ''}`}>{naira(value)}</span>;
}

type IconType = ComponentType<{ size?: number | string; className?: string }>;

export const STATUS: Record<WeekStatus, { label: string; managerLabel: string; Icon: IconType }> = {
  paid: { label: 'Paid', managerLabel: 'Confirmed', Icon: CircleCheck },
  awaiting: { label: 'To confirm', managerLabel: 'Waiting for confirmation', Icon: Hourglass },
  partial: { label: 'Part paid', managerLabel: 'Part paid', Icon: TriangleAlert },
  missed: { label: 'Not paid', managerLabel: 'Not paid', Icon: CircleX },
  due: { label: 'Due', managerLabel: 'Due', Icon: Clock },
  waived: { label: 'Excused', managerLabel: 'Excused', Icon: Ban },
  upcoming: { label: 'Upcoming', managerLabel: 'Upcoming', Icon: Clock },
};

export function StatusPill({
  status,
  late,
  manager,
}: {
  status: WeekStatus;
  late?: boolean;
  manager?: boolean;
}) {
  const s = STATUS[status];
  return (
    <span className={`pill ${status}`}>
      <s.Icon />
      {manager ? s.managerLabel : s.label}
      {late && status === 'paid' ? ' · late' : ''}
    </span>
  );
}

export const CATEGORIES: Record<ExpenseCategory, { label: string; Icon: IconType }> = {
  repair: { label: 'Repair', Icon: Wrench },
  tyres: { label: 'Tyres', Icon: Disc },
  service: { label: 'Oil & service', Icon: Droplet },
  papers: { label: 'Papers & permits', Icon: FileText },
  levy: { label: 'Union & levies', Icon: Ticket },
  insurance: { label: 'Insurance', Icon: ShieldCheck },
  other: { label: 'Other', Icon: Ellipsis },
};

export const CATEGORY_ORDER: ExpenseCategory[] = ['repair', 'tyres', 'service', 'papers', 'levy', 'insurance', 'other'];

export function Empty({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <div>{children}</div>
    </div>
  );
}

export function greeting(now = new Date()): string {
  const h = now.getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Opens WhatsApp with a ready message. Returns the link for an <a>. */
export function whatsappLink(phone: string | null, text: string): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  const intl = digits.startsWith('0') ? `234${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}
