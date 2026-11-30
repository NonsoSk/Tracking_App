import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, formatDuration, nextWeekday, weekday } from './dates';
import { describeChange } from './audit';
import { buildLedgers, buildPayback, buildVehicleLedger, catchUpWeeks, monthlySummary, payableWeeks, rateFor, weekDueFor } from './ledger';
import { naira, nairaShort, parseAmount } from './money';
import { createSampleSnapshot } from './sample';
import { type AuditEntry, type Expense, type Payment, receiptRequired, type Vehicle, type Waiver } from './types';

const FIRST_DUE = '2026-10-03'; // a Saturday

function vehicle(overrides: Partial<Vehicle> = {}): Vehicle {
  return {
    id: 'v1',
    businessId: 'b1',
    name: 'Keke 1',
    plate: null,
    firstDueDate: FIRST_DUE,
    rates: [{ from: FIRST_DUE, amount: 60_000 }],
    graceDays: 1,
    purchaseCost: 600_000,
    managerId: 'm',
    archived: false,
    createdAt: '2026-09-20T00:00:00Z',
    ...overrides,
  };
}

let n = 0;
function payment(weekDue: string, amount = 60_000, status: Payment['status'] = 'confirmed', paidOn = weekDue): Payment {
  return {
    id: `p${++n}`,
    businessId: 'b1',
    vehicleId: 'v1',
    weekDue,
    amount,
    paidOn,
    method: 'opay',
    note: null,
    receipt: null,
    status,
    recordedBy: 'm',
    source: 'app',
    reference: null,
    sharedAt: null,
    confirmedAt: null,
    createdAt: `${paidOn}T00:00:00Z`,
  };
}

function expense(spentOn: string, amount: number, extra: Partial<Expense> = {}): Expense {
  return {
    id: `e${++n}`,
    businessId: 'b1',
    vehicleId: 'v1',
    category: 'repair',
    amount,
    spentOn,
    note: null,
    receipt: null,
    status: 'approved',
    recordedBy: 'o',
    deductedFromWeek: null,
    createdAt: `${spentOn}T00:00:00Z`,
    ...extra,
  };
}

const ledger = (
  today: string,
  data: { payments?: Payment[]; expenses?: Expense[]; waivers?: Waiver[] } = {},
  v = vehicle(),
) => buildVehicleLedger(v, { payments: [], expenses: [], waivers: [], ...data }, today);

describe('dates and money', () => {
  it('steps through dates across month and year ends', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(daysBetween('2026-02-27', '2026-03-01')).toBe(2);
    expect(weekday(FIRST_DUE)).toBe(6);
    expect(nextWeekday('2026-11-30', 6)).toBe('2026-12-05');
    expect(nextWeekday('2026-12-05', 6)).toBe('2026-12-05');
  });

  it('formats and reads naira', () => {
    expect(naira(60000)).toBe('₦60,000');
    expect(naira(-1500)).toBe('−₦1,500');
    expect(nairaShort(4_200_000)).toBe('₦4.2m');
    expect(nairaShort(45_000)).toBe('₦45k');
    expect(parseAmount('₦60,000')).toBe(60000);
    expect(parseAmount('45k')).toBe(45000);
    expect(parseAmount('abc')).toBeNull();
  });

  it('describes durations in plain words', () => {
    expect(formatDuration(1)).toBe('1 week');
    expect(formatDuration(13)).toBe('about 3 months');
    expect(formatDuration(70)).toBe('about 1 year and 4 months');
  });
});

describe('weeks', () => {
  it('lists weeks from the first due date up to the current week', () => {
    const l = ledger('2026-10-20'); // a Tuesday in week 3 (due Sat 17 Oct is week 3)
    expect(l.weeks.map((w) => w.due)).toEqual(['2026-10-03', '2026-10-10', '2026-10-17', '2026-10-24']);
    expect(l.weeks[3].start).toBe('2026-10-18');
  });

  it('marks weeks paid, missed, partial, waiting and due', () => {
    const l = ledger('2026-10-27', {
      payments: [
        payment('2026-10-03'),
        payment('2026-10-17', 30_000),
        payment('2026-10-24', 60_000, 'pending'),
      ],
    });
    expect(l.weeks.map((w) => w.status)).toEqual(['paid', 'missed', 'partial', 'awaiting', 'due']);
    expect(l.totals.received).toBe(90_000);
    // Weeks past their grace day: 3 Oct, 10 Oct, 17 Oct, 24 Oct (grace ended Sun 25 Oct).
    expect(l.totals.expectedToDate).toBe(240_000);
    // 10 Oct missed and 17 Oct half paid; 24 Oct is sent and waiting for the owner.
    expect(l.totals.arrears).toBe(90_000);
    expect(l.totals.toConfirm).toBe(60_000);
  });

  it('gives the grace day before calling a week missed', () => {
    expect(ledger('2026-10-04').weeks[0].status).toBe('due');
    expect(ledger('2026-10-05').weeks[0].status).toBe('missed');
  });

  it('focuses on last week during its grace day, then moves on', () => {
    expect(ledger('2026-10-04').focusWeek?.due).toBe('2026-10-03');
    expect(ledger('2026-10-04', { payments: [payment('2026-10-03')] }).focusWeek?.due).toBe('2026-10-10');
    expect(ledger('2026-10-05').focusWeek?.due).toBe('2026-10-10');
  });

  it('flags late payments and counts the on-time streak', () => {
    const l = ledger('2026-10-26', {
      payments: [
        payment('2026-10-03'),
        payment('2026-10-10', 60_000, 'confirmed', '2026-10-14'), // late
        payment('2026-10-17'),
        payment('2026-10-24', 60_000, 'confirmed', '2026-10-25'), // on the grace day
      ],
    });
    expect(l.weeks[1].late).toBe(true);
    expect(l.counts.late).toBe(1);
    expect(l.streak).toBe(2);
  });

  it('skips waived weeks in arrears and the streak', () => {
    const l = ledger('2026-10-19', {
      payments: [payment('2026-10-03'), payment('2026-10-17')],
      waivers: [{ id: 'w', businessId: 'b1', vehicleId: 'v1', weekDue: '2026-10-10', reason: 'Repair', createdAt: '' }],
    });
    expect(l.weeks[1].status).toBe('waived');
    expect(l.totals.arrears).toBe(0);
    expect(l.streak).toBe(2);
  });

  it('counts an approved expense paid from the week towards that week', () => {
    const l = ledger('2026-10-05', {
      payments: [payment('2026-10-03', 45_000)],
      expenses: [expense('2026-10-01', 15_000, { deductedFromWeek: '2026-10-03', recordedBy: 'm' })],
    });
    const w = l.weeks[0];
    expect(w.status).toBe('paid');
    expect(l.totals.income).toBe(60_000);
    expect(l.totals.expenses).toBe(15_000);
    expect(l.totals.net).toBe(45_000);
  });

  it('waits for the owner when a deducted expense is not approved yet', () => {
    const l = ledger('2026-10-03', {
      payments: [payment('2026-10-03', 45_000)],
      expenses: [expense('2026-10-01', 15_000, { deductedFromWeek: '2026-10-03', status: 'pending' })],
    });
    expect(l.weeks[0].status).toBe('awaiting');
    expect(l.weeks[0].remaining).toBe(0);
  });

  it('uses the weekly amount in force for each week', () => {
    const v = vehicle({ rates: [{ from: FIRST_DUE, amount: 60_000 }, { from: '2026-10-17', amount: 70_000 }] });
    expect(rateFor(v, '2026-10-10')).toBe(60_000);
    expect(rateFor(v, '2026-10-17')).toBe(70_000);
    const l = ledger('2026-10-19', {}, v);
    expect(l.totals.expectedToDate).toBe(60_000 + 60_000 + 70_000);
  });

  it('files a payment under the week its date falls in', () => {
    const v = vehicle();
    expect(weekDueFor(v, '2026-10-03')).toBe('2026-10-03');
    expect(weekDueFor(v, '2026-10-04')).toBe('2026-10-10');
    expect(weekDueFor(v, '2026-09-01')).toBe('2026-10-03');
  });

  it('offers the open week first, then unpaid weeks, then next week', () => {
    const l = ledger('2026-10-15', { payments: [payment('2026-10-03', 20_000)] });
    expect(payableWeeks(l, '2026-10-15').map((w) => [w.due, w.remaining])).toEqual([
      ['2026-10-17', 60_000],
      ['2026-10-10', 60_000],
      ['2026-10-03', 40_000],
      ['2026-10-24', 60_000],
    ]);
  });

  it('offers next week once this week is sent', () => {
    const l = ledger('2026-10-04', { payments: [payment('2026-10-03', 60_000, 'pending')] });
    expect(payableWeeks(l, '2026-10-04').map((w) => w.due)).toEqual(['2026-10-10']);
  });
});

describe('payback', () => {
  it('projects the break-even date from the recent pace', () => {
    // Cost 600k. Three weeks settled at 60k, one 20k expense: net 160k, pace 160k/3.
    const l = ledger('2026-10-19', {
      payments: [payment('2026-10-03'), payment('2026-10-10'), payment('2026-10-17')],
      expenses: [expense('2026-10-08', 20_000)],
    });
    const p = buildPayback([l], '2026-10-19');
    expect(p.net).toBe(160_000);
    expect(p.remaining).toBe(440_000);
    expect(p.paceBasis).toBe('actual');
    expect(p.weeksLeft).toBe(Math.ceil(440_000 / (160_000 / 3)));
    expect(p.breakEvenDate).toBe(addDays('2026-10-24', 7 * (p.weeksLeft! - 1)));
    expect(p.plannedBreakEven).toBe(addDays(FIRST_DUE, 7 * 9));
  });

  it('uses the weekly amount before any week has settled', () => {
    const p = buildPayback([ledger('2026-09-29')], '2026-09-29');
    expect(p.paceBasis).toBe('plan');
    expect(p.weeksLeft).toBe(10);
  });

  it('reports profit and the week it broke even', () => {
    const v = vehicle({ purchaseCost: 100_000 });
    const l = ledger('2026-10-12', { payments: [payment('2026-10-03'), payment('2026-10-10')] }, v);
    const p = buildPayback([l], '2026-10-12');
    expect(p.recovered).toBe(true);
    expect(p.profit).toBe(20_000);
    expect(p.recoveredOn).toBe('2026-10-10');
    expect(p.weeksLeft).toBeNull();
  });
});

describe('sample data', () => {
  it('builds a believable half year', () => {
    const today = '2026-11-30';
    const s = createSampleSnapshot(today);
    const [l] = buildLedgers(s, today);
    expect(l.counts.missed).toBe(1);
    expect(l.counts.waived).toBe(1);
    expect(l.counts.partial).toBe(1);
    expect(l.pendingPayments).toHaveLength(1);
    expect(l.pendingExpenses).toHaveLength(1);
    expect(l.focusWeek?.due).toBe('2026-12-05');
    const p = buildPayback([l], today);
    expect(p.progress).toBeGreaterThan(0.2);
    expect(p.progress).toBeLessThan(0.5);
    expect(monthlySummary([l], s.expenses).length).toBeGreaterThanOrEqual(6);
  });
});

describe('catching up on past weeks', () => {
  it('lists past weeks with nothing recorded', () => {
    const l = ledger('2026-10-27', {
      payments: [payment('2026-10-10')],
      expenses: [expense('2026-10-15', 5_000, { deductedFromWeek: '2026-10-17', status: 'pending' })],
      waivers: [{ id: 'w', businessId: 'b1', vehicleId: 'v1', weekDue: '2026-10-24', reason: null, createdAt: '' }],
    });
    // 3 Oct is empty; 10 Oct paid; 17 Oct has a deduction; 24 Oct excused; 31 Oct not over yet.
    expect(catchUpWeeks(l).map((w) => w.due)).toEqual(['2026-10-03']);
  });
});

describe('change history', () => {
  const names = (id: string | null) => (id === 'm' ? 'Musa' : id === 'o' ? 'You' : 'Someone');
  const entry = (table: string, action: AuditEntry['action'], before: object | null, after: object | null): AuditEntry => ({
    id: '1',
    table,
    rowId: 'r',
    action,
    actorMemberId: action === 'insert' ? 'm' : 'o',
    before: before as AuditEntry['before'],
    after: after as AuditEntry['after'],
    at: '2026-11-30T10:00:00Z',
  });

  it('says plainly who did what', () => {
    const p = { amount: 60_000, weekDue: '2026-12-05', status: 'pending', sharedAt: null };
    expect(describeChange(entry('payments', 'insert', null, p), names)).toBe('Musa recorded ₦60,000 for the week due Sat 5 Dec');
    expect(describeChange(entry('payments', 'update', p, { ...p, status: 'confirmed' }), names)).toBe(
      'You confirmed ₦60,000 for the week due Sat 5 Dec',
    );
    expect(describeChange(entry('payments', 'update', p, { ...p, amount: 50_000 }), names)).toBe(
      'You changed a payment from ₦60,000 to ₦50,000',
    );
    expect(describeChange(entry('payments', 'delete', p, null), names)).toBe('You deleted a payment of ₦60,000 for the week due Sat 5 Dec');
    expect(describeChange(entry('vehicles', 'update', { name: 'K', rates: [{ amount: 60_000 }] }, { name: 'K', rates: [{ amount: 60_000 }, { amount: 70_000 }] }), names)).toBe(
      'You changed the weekly amount to ₦70,000',
    );
  });
});

describe('receipts', () => {
  it('are required only for payments the manager records', () => {
    expect(receiptRequired('app')).toBe(true);
    expect(receiptRequired('owner')).toBe(false);
    expect(receiptRequired('auto')).toBe(false);
  });
});
