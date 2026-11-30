import { addDays, nextWeekday } from './dates';
import type { Expense, ExpenseCategory, ISODate, Payment, Snapshot } from './types';

/** A small deterministic random generator so the sample looks the same on every load. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export const SAMPLE_IDS = {
  business: 'biz_sample',
  owner: 'mem_owner',
  manager: 'mem_manager',
  vehicle: 'veh_sample',
};

/**
 * Half a year of made-up history for one keke, ending today, so a new visitor
 * sees what the app looks like in use. Shown with a "Sample data" label.
 */
export function createSampleSnapshot(today: ISODate): Snapshot {
  const rand = seeded(7);
  const weeks = 26;
  const lastDue = addDays(nextWeekday(today, 6), -7); // the most recent Saturday before today
  const firstDue = addDays(lastDue, -7 * (weeks - 1));
  const created = `${addDays(firstDue, -10)}T09:00:00.000Z`;
  const { business: businessId, owner, manager, vehicle: vehicleId } = SAMPLE_IDS;

  const payments: Payment[] = [];
  const expenses: Expense[] = [];
  let n = 0;
  const id = (p: string) => `${p}_${++n}`;

  const pay = (weekDue: ISODate, amount: number, paidOn: ISODate, status: Payment['status'] = 'confirmed') =>
    payments.push({
      id: id('pay'),
      businessId,
      vehicleId,
      weekDue,
      amount,
      paidOn,
      method: 'opay',
      note: null,
      receipt: null,
      status,
      recordedBy: manager,
      source: 'app',
      reference: null,
      confirmedAt: status === 'confirmed' ? `${paidOn}T19:30:00.000Z` : null,
      createdAt: `${paidOn}T18:00:00.000Z`,
    });

  const spend = (
    spentOn: ISODate,
    category: ExpenseCategory,
    amount: number,
    note: string,
    by = owner,
    deductedFromWeek: ISODate | null = null,
    status: Expense['status'] = 'approved',
  ) =>
    expenses.push({
      id: id('exp'),
      businessId,
      vehicleId,
      category,
      amount,
      spentOn,
      note,
      receipt: null,
      status,
      recordedBy: by,
      deductedFromWeek,
      createdAt: `${spentOn}T12:00:00.000Z`,
    });

  for (let i = 0; i < weeks; i++) {
    const due = addDays(firstDue, i * 7);
    const r = rand();
    if (i === 9) continue; // a missed week
    if (i === 15) {
      // off the road for a gearbox repair, excused below
      continue;
    }
    if (i === 5) {
      pay(due, 40_000, due);
      pay(due, 20_000, addDays(due, 4)); // made up the rest mid-week, late
      continue;
    }
    if (i === 19) {
      pay(due, 45_000, due); // tyre bought from the week's money
      spend(addDays(due, -2), 'tyres', 15_000, 'Rear tyre', manager, due);
      continue;
    }
    if (i === 22) {
      pay(due, 30_000, due); // still owes half
      continue;
    }
    // The latest weekend's money is sent but the owner hasn't confirmed it yet.
    if (i === weeks - 1) pay(due, 60_000, due, 'pending');
    else pay(due, 60_000, r < 0.7 ? due : addDays(due, 1));
  }

  spend(addDays(firstDue, -8), 'papers', 38_000, 'Registration, number plate and permit');
  for (let i = 3; i < weeks; i += 5) spend(addDays(firstDue, i * 7 - 3), 'service', 12_500, 'Engine oil and filter');
  spend(addDays(firstDue, 15 * 7 - 4), 'repair', 85_000, 'Gearbox repair');
  spend(addDays(firstDue, 11 * 7 - 1), 'levy', 10_000, 'Union ticket');
  spend(addDays(firstDue, 24 * 7 - 2), 'repair', 18_000, 'Brake pads', manager, null, 'pending');

  return {
    business: {
      id: businessId,
      name: 'Sample Keke Business',
      payoutLabel: 'OPay · 0812 *** 4567',
      createdAt: created,
    },
    members: [
      { id: owner, businessId, name: 'Owner', phone: null, role: 'owner' },
      { id: manager, businessId, name: 'Musa', phone: '0803 000 0000', role: 'manager' },
    ],
    vehicles: [
      {
        id: vehicleId,
        businessId,
        name: 'Keke 1',
        plate: 'LSR 123 XY',
        firstDueDate: firstDue,
        rates: [{ from: firstDue, amount: 60_000 }],
        graceDays: 1,
        purchaseCost: 4_200_000,
        managerId: manager,
        archived: false,
        createdAt: created,
      },
    ],
    payments,
    expenses,
    waivers: [
      {
        id: 'wv_1',
        businessId,
        vehicleId,
        weekDue: addDays(firstDue, 15 * 7),
        reason: 'Off the road for gearbox repair',
        createdAt: created,
      },
    ],
  };
}
