import { addDays, daysBetween, monthKey } from './dates';
import type {
  Expense,
  ExpenseCategory,
  ISODate,
  Payment,
  Snapshot,
  Vehicle,
  Waiver,
} from './types';

export type WeekStatus =
  /** Covered in full and confirmed by the owner. */
  | 'paid'
  /** The manager says it is sent; the owner has not confirmed yet. */
  | 'awaiting'
  /** Some of it is confirmed, the rest is outstanding. */
  | 'partial'
  /** Past the due date and grace days with nothing received. */
  | 'missed'
  /** This week, not yet paid, still on time. */
  | 'due'
  /** Excused by the owner. */
  | 'waived'
  /** Has not started yet. */
  | 'upcoming';

export interface Week {
  vehicleId: string;
  /** 1 for the first remittance week. */
  number: number;
  start: ISODate;
  due: ISODate;
  /** Last day before an unpaid week counts as missed. */
  graceEnd: ISODate;
  expected: number;
  /** Confirmed payments. */
  confirmed: number;
  /** Payments waiting for the owner to confirm. */
  pending: number;
  /** Approved expenses the manager paid out of this week's money. */
  deducted: number;
  /** Expenses taken from this week's money that the owner has not approved yet. */
  deductedPending: number;
  /** confirmed + deducted */
  covered: number;
  /** What is still to be sent once pending items are counted. */
  remaining: number;
  waived: boolean;
  waiverReason: string | null;
  status: WeekStatus;
  /** Paid in full, but after the grace days. */
  late: boolean;
  /** today is after graceEnd */
  overdue: boolean;
  payments: Payment[];
  deductions: Expense[];
}

export interface LedgerTotals {
  /** Expected for weeks that are past their grace days, excluding waived weeks. */
  expectedToDate: number;
  /** Confirmed cash received, all time. */
  received: number;
  /** Approved expenses the manager paid from remittances, all time. */
  deducted: number;
  /** received + deducted */
  income: number;
  /** Approved expenses, all time (including deducted ones). */
  expenses: number;
  /** income − expenses */
  net: number;
  /** Still owed for past weeks, not counting what is waiting to be confirmed. Negative when paid ahead. */
  arrears: number;
  /** Payments and deducted expenses waiting for the owner, all weeks. */
  toConfirm: number;
}

export interface VehicleLedger {
  vehicle: Vehicle;
  weeks: Week[];
  /** The week that needs attention now, or the latest one if all are settled. */
  focusWeek: Week | null;
  /** The next due date that is not yet paid. */
  nextDue: ISODate;
  totals: LedgerTotals;
  counts: Record<WeekStatus, number> & { late: number };
  /** Weeks in a row, most recent first, paid in full and on time. */
  streak: number;
  pendingPayments: Payment[];
  pendingExpenses: Expense[];
  /** Weekly cash flow, oldest first: covered minus expenses dated in that week. */
  weeklyNet: { due: ISODate; income: number; expenses: number; net: number; settled: boolean }[];
}

/** The weekly amount in force for a week due on `due`. */
export function rateFor(vehicle: Vehicle, due: ISODate): number {
  let amount = vehicle.rates[0]?.amount ?? 0;
  for (const r of vehicle.rates) {
    if (r.from <= due) amount = r.amount;
  }
  return amount;
}

/** 0-based index of the week that a date belongs to (weeks end on their due date). */
export function weekIndex(vehicle: Vehicle, date: ISODate): number {
  return Math.floor((daysBetween(vehicle.firstDueDate, date) + 6) / 7);
}

export function dueDateOf(vehicle: Vehicle, index: number): ISODate {
  return addDays(vehicle.firstDueDate, index * 7);
}

/** The due date of the week a date falls in. */
export function weekDueFor(vehicle: Vehicle, date: ISODate): ISODate {
  return dueDateOf(vehicle, Math.max(0, weekIndex(vehicle, date)));
}

interface VehicleData {
  payments: Payment[];
  expenses: Expense[];
  waivers: Waiver[];
}

function emptyCounts(): VehicleLedger['counts'] {
  return { paid: 0, awaiting: 0, partial: 0, missed: 0, due: 0, waived: 0, upcoming: 0, late: 0 };
}

export function buildVehicleLedger(vehicle: Vehicle, data: VehicleData, today: ISODate): VehicleLedger {
  const payments = data.payments.filter((p) => p.vehicleId === vehicle.id && p.status !== 'rejected');
  const expenses = data.expenses.filter((e) => e.vehicleId === vehicle.id && e.status !== 'rejected');
  const waivers = data.waivers.filter((w) => w.vehicleId === vehicle.id);

  const clampIdx = (d: ISODate) => Math.max(0, weekIndex(vehicle, d));
  const currentIdx = weekIndex(vehicle, today);
  let lastIdx = currentIdx;
  for (const p of payments) lastIdx = Math.max(lastIdx, clampIdx(p.weekDue));
  for (const e of expenses) if (e.deductedFromWeek) lastIdx = Math.max(lastIdx, clampIdx(e.deductedFromWeek));

  const weeks: Week[] = [];
  for (let i = 0; i <= lastIdx; i++) weeks.push(blankWeek(vehicle, i, today));

  for (const p of payments) {
    const w = weeks[clampIdx(p.weekDue)];
    if (!w) continue;
    w.payments.push(p);
    if (p.status === 'confirmed') w.confirmed += p.amount;
    else w.pending += p.amount;
  }
  for (const e of expenses) {
    if (!e.deductedFromWeek) continue;
    const w = weeks[clampIdx(e.deductedFromWeek)];
    if (!w) continue;
    w.deductions.push(e);
    if (e.status === 'approved') w.deducted += e.amount;
    else w.deductedPending += e.amount;
  }
  for (const wv of waivers) {
    const w = weeks[clampIdx(wv.weekDue)];
    if (w) {
      w.waived = true;
      w.waiverReason = wv.reason;
    }
  }

  const counts = emptyCounts();
  for (const w of weeks) {
    w.covered = w.confirmed + w.deducted;
    w.overdue = today > w.graceEnd;
    const inFlight = w.pending + w.deductedPending;
    w.remaining = w.waived ? 0 : Math.max(0, w.expected - w.covered - inFlight);
    if (w.waived) w.status = 'waived';
    else if (w.covered >= w.expected) w.status = 'paid';
    else if (inFlight > 0) w.status = 'awaiting';
    else if (w.covered > 0) w.status = 'partial';
    else if (w.overdue) w.status = 'missed';
    else if (today < w.start) w.status = 'upcoming';
    else w.status = 'due';

    if (w.status === 'paid') {
      const lastPaid = w.payments
        .filter((p) => p.status === 'confirmed')
        .reduce<ISODate>((max, p) => (p.paidOn > max ? p.paidOn : max), '');
      w.late = lastPaid > w.graceEnd;
      if (w.late) counts.late++;
    }
    counts[w.status]++;
  }

  // The week that needs attention: the earliest one still within its grace days
  // that isn't settled. Otherwise the latest week that has started.
  const open = weeks.find(
    (w) => !w.overdue && w.status !== 'paid' && w.status !== 'waived' && w.status !== 'upcoming',
  );
  const started = [...weeks].reverse().find((w) => w.start <= today) ?? null;
  const focusWeek = open ?? started ?? weeks[0] ?? null;

  const firstUnsettled = weeks.find(
    (w) => !w.overdue && (w.status === 'due' || w.status === 'awaiting' || w.status === 'partial' || w.status === 'upcoming'),
  );
  const nextDue = firstUnsettled?.due ?? dueDateOf(vehicle, Math.max(lastIdx + 1, currentIdx + 1, 0));

  let streak = 0;
  for (let i = weeks.length - 1; i >= 0; i--) {
    const w = weeks[i];
    if (w.status === 'waived') continue;
    if (w.status === 'paid' && !w.late) streak++;
    else if (!w.overdue) continue; // the current week, still open, doesn't break a streak
    else break;
  }

  const settled = (w: Week) => w.overdue || w.status === 'paid' || w.status === 'waived';
  const totals: LedgerTotals = {
    expectedToDate: 0,
    received: 0,
    deducted: 0,
    income: 0,
    expenses: 0,
    net: 0,
    arrears: 0,
    toConfirm: 0,
  };
  for (const w of weeks) {
    totals.received += w.confirmed;
    totals.deducted += w.deducted;
    totals.toConfirm += w.pending + w.deductedPending;
    if (w.overdue && !w.waived) {
      totals.expectedToDate += w.expected;
      totals.arrears += w.expected - w.covered - w.pending - w.deductedPending;
    }
  }
  totals.income = totals.received + totals.deducted;

  const weeklyNet = weeks.map((w) => ({
    due: w.due,
    income: w.covered,
    expenses: 0,
    net: w.covered,
    settled: settled(w),
  }));
  for (const e of expenses) {
    if (e.status !== 'approved') continue;
    totals.expenses += e.amount;
    if (weeklyNet.length) {
      const idx = Math.min(weeklyNet.length - 1, clampIdx(e.spentOn));
      weeklyNet[idx].expenses += e.amount;
      weeklyNet[idx].net -= e.amount;
    }
  }
  totals.net = totals.income - totals.expenses;

  return {
    vehicle,
    weeks,
    focusWeek,
    nextDue,
    totals,
    counts,
    streak,
    pendingPayments: payments.filter((p) => p.status === 'pending'),
    pendingExpenses: expenses.filter((e) => e.status === 'pending'),
    weeklyNet,
  };
}

export interface Payback {
  investment: number;
  net: number;
  /** net / investment, can pass 1. */
  progress: number;
  recovered: boolean;
  /** net − investment once recovered, else 0. */
  profit: number;
  /** What is left to recover. */
  remaining: number;
  /** Average net per week across recent settled weeks. */
  pace: number;
  /** Whether pace comes from real weeks or, before any week has settled, from the weekly amount. */
  paceBasis: 'actual' | 'plan';
  weeksLeft: number | null;
  breakEvenDate: ISODate | null;
  /** When it would have been recovered if every week were paid in full with no expenses. */
  plannedBreakEven: ISODate | null;
  /** The week the running total first passed the investment. */
  recoveredOn: ISODate | null;
  /** Yearly net as a share of the investment, at the current pace. */
  annualReturn: number | null;
  startDate: ISODate | null;
}

const PACE_WINDOW = 12;

/** Payback for one or more kekes taken together. */
export function buildPayback(ledgers: VehicleLedger[], today: ISODate): Payback {
  const investment = ledgers.reduce((s, l) => s + l.vehicle.purchaseCost, 0);
  const net = ledgers.reduce((s, l) => s + l.totals.net, 0);

  let pace = 0;
  let basis: Payback['paceBasis'] = 'actual';
  let anySettled = false;
  for (const l of ledgers) {
    const settled = l.weeklyNet.filter((w) => w.settled).slice(-PACE_WINDOW);
    if (settled.length) {
      anySettled = true;
      pace += settled.reduce((s, w) => s + w.net, 0) / settled.length;
    } else {
      pace += rateFor(l.vehicle, today);
    }
  }
  if (!anySettled) basis = 'plan';

  const remaining = Math.max(0, investment - net);
  const recovered = investment > 0 && net >= investment;
  const nextDue = ledgers.map((l) => l.nextDue).sort()[0] ?? null;

  let weeksLeft: number | null = null;
  let breakEvenDate: ISODate | null = null;
  if (!recovered && pace > 0 && nextDue) {
    weeksLeft = Math.ceil(remaining / pace);
    breakEvenDate = addDays(nextDue, 7 * (weeksLeft - 1));
  }

  let plannedBreakEven: ISODate | null = null;
  let recoveredOn: ISODate | null = null;
  let startDate: ISODate | null = null;
  if (ledgers.length === 1) {
    const l = ledgers[0];
    const v = l.vehicle;
    startDate = v.firstDueDate;
    const rate = rateFor(v, v.firstDueDate);
    if (rate > 0 && v.purchaseCost > 0) {
      plannedBreakEven = addDays(v.firstDueDate, 7 * (Math.ceil(v.purchaseCost / rate) - 1));
    }
    if (recovered) {
      let running = 0;
      for (const w of l.weeklyNet) {
        running += w.net;
        if (running >= v.purchaseCost) {
          recoveredOn = w.due;
          break;
        }
      }
    }
  } else if (ledgers.length > 1) {
    startDate = ledgers.map((l) => l.vehicle.firstDueDate).sort()[0];
  }

  return {
    investment,
    net,
    progress: investment > 0 ? net / investment : 0,
    recovered,
    profit: recovered ? net - investment : 0,
    remaining,
    pace,
    paceBasis: basis,
    weeksLeft,
    breakEvenDate,
    plannedBreakEven,
    recoveredOn,
    annualReturn: investment > 0 && pace > 0 ? (pace * 52) / investment : null,
    startDate,
  };
}

export interface MonthRow {
  month: string; // YYYY-MM
  income: number;
  expenses: number;
  net: number;
}

/** Month by month, newest first. Income is counted by the week's due date, expenses by the day spent. */
export function monthlySummary(ledgers: VehicleLedger[], snapshotExpenses: Expense[]): MonthRow[] {
  const rows = new Map<string, MonthRow>();
  const row = (m: string) => {
    let r = rows.get(m);
    if (!r) {
      r = { month: m, income: 0, expenses: 0, net: 0 };
      rows.set(m, r);
    }
    return r;
  };
  const ids = new Set(ledgers.map((l) => l.vehicle.id));
  for (const l of ledgers) for (const w of l.weeks) if (w.covered) row(monthKey(w.due)).income += w.covered;
  for (const e of snapshotExpenses) {
    if (e.status === 'approved' && ids.has(e.vehicleId)) row(monthKey(e.spentOn)).expenses += e.amount;
  }
  for (const r of rows.values()) r.net = r.income - r.expenses;
  return [...rows.values()].sort((a, b) => (a.month < b.month ? 1 : -1));
}

export function expensesByCategory(expenses: Expense[], vehicleIds: Set<string>) {
  const totals = new Map<ExpenseCategory, number>();
  for (const e of expenses) {
    if (e.status !== 'approved' || !vehicleIds.has(e.vehicleId)) continue;
    totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount);
  }
  return [...totals.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
}

export function buildLedgers(snapshot: Snapshot, today: ISODate, vehicleIds?: string[]): VehicleLedger[] {
  const vehicles = snapshot.vehicles.filter((v) => !v.archived && (!vehicleIds || vehicleIds.includes(v.id)));
  return vehicles.map((v) => buildVehicleLedger(v, snapshot, today));
}

/** Weeks the manager can pay towards: the open week, then unpaid past weeks, then the week after. */
export function payableWeeks(ledger: VehicleLedger, today: ISODate): Week[] {
  const v = ledger.vehicle;
  const focus = ledger.focusWeek;
  const behind = ledger.weeks.filter((w) => w.overdue && w.remaining > 0 && w !== focus).reverse();
  const nextIdx = focus ? focus.number : Math.max(0, weekIndex(v, today));
  const next = ledger.weeks[nextIdx] ?? blankWeek(v, nextIdx, today);
  const out: Week[] = [];
  if (focus && focus.remaining > 0) out.push(focus);
  out.push(...behind);
  if (next !== focus && next.remaining > 0) out.push(next);
  return out;
}

function blankWeek(vehicle: Vehicle, index: number, today: ISODate): Week {
  const due = dueDateOf(vehicle, index);
  const expected = rateFor(vehicle, due);
  const start = addDays(due, -6);
  return {
    vehicleId: vehicle.id,
    number: index + 1,
    start,
    due,
    graceEnd: addDays(due, vehicle.graceDays),
    expected,
    confirmed: 0,
    pending: 0,
    deducted: 0,
    deductedPending: 0,
    covered: 0,
    remaining: expected,
    waived: false,
    waiverReason: null,
    status: today < start ? 'upcoming' : 'due',
    late: false,
    overdue: false,
    payments: [],
    deductions: [],
  };
}

/**
 * Past weeks with nothing recorded at all: no payment, no expense taken from
 * the week's money, not excused. These are the weeks an owner who ran the
 * business before using the app can fill in at once.
 */
export function catchUpWeeks(ledger: VehicleLedger): Week[] {
  return ledger.weeks.filter(
    (w) => w.overdue && !w.waived && w.payments.length === 0 && w.deductions.length === 0,
  );
}
