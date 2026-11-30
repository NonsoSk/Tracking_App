/** A calendar date with no time, written YYYY-MM-DD. */
export type ISODate = string;

export type Role = 'owner' | 'manager';

export interface Business {
  id: string;
  name: string;
  /** Where remittances are sent, shown to the manager, e.g. "OPay · 0812 *** 4567". */
  payoutLabel: string;
  createdAt: string;
}

export interface Member {
  id: string;
  businessId: string;
  name: string;
  phone: string | null;
  role: Role;
  /** Whether someone's phone is signed in as this person (online version only). */
  connected?: boolean;
  /** Other names this person's transfers may arrive under (a spouse's account, a business name). */
  payerNames?: string[];
}

/** The weekly amount from a given week onwards. */
export interface RateChange {
  from: ISODate;
  amount: number;
}

export interface Vehicle {
  id: string;
  businessId: string;
  name: string;
  plate: string | null;
  /** The first remittance day. Every later due date falls 7 days apart. */
  firstDueDate: ISODate;
  /** Weekly amount history, oldest first. */
  rates: RateChange[];
  /** Days after the due date before an unpaid week counts as missed. */
  graceDays: number;
  /** Everything spent to get the keke on the road (purchase, papers, etc.). */
  purchaseCost: number;
  managerId: string | null;
  archived: boolean;
  createdAt: string;
}

export type PaymentStatus = 'pending' | 'confirmed' | 'rejected';
export type PaymentMethod = 'opay' | 'transfer' | 'cash' | 'other';
/** app: the manager tapped "I've sent it". owner: the owner entered it. auto: a bank or wallet notification. */
export type PaymentSource = 'app' | 'owner' | 'auto';

export interface Payment {
  id: string;
  businessId: string;
  vehicleId: string;
  /** The due date of the week this payment is for. */
  weekDue: ISODate;
  amount: number;
  paidOn: ISODate;
  method: PaymentMethod;
  note: string | null;
  receipt: string | null;
  status: PaymentStatus;
  recordedBy: string;
  source: PaymentSource;
  /** Bank or wallet reference, used to avoid recording one transfer twice. */
  reference: string | null;
  /** When the manager shared the receipt on WhatsApp from the app. */
  sharedAt: string | null;
  /** Fingerprint of the receipt photo, so one receipt can't be used for two payments. */
  receiptHash?: string | null;
  confirmedAt: string | null;
  createdAt: string;
}

export type ExpenseCategory =
  | 'repair'
  | 'tyres'
  | 'service'
  | 'papers'
  | 'levy'
  | 'insurance'
  | 'other';

export type ExpenseStatus = 'approved' | 'pending' | 'rejected';

export interface Expense {
  id: string;
  businessId: string;
  vehicleId: string;
  category: ExpenseCategory;
  amount: number;
  spentOn: ISODate;
  note: string | null;
  receipt: string | null;
  /** Fingerprint of the receipt photo, so one receipt can't be used twice. */
  receiptHash?: string | null;
  status: ExpenseStatus;
  recordedBy: string;
  /**
   * When the manager paid this out of a week's remittance, the due date of
   * that week. Once approved it counts towards that week's amount.
   */
  deductedFromWeek: ISODate | null;
  createdAt: string;
}

/** A week the owner has excused, for example while the keke was off the road. */
export interface Waiver {
  id: string;
  businessId: string;
  vehicleId: string;
  weekDue: ISODate;
  reason: string | null;
  createdAt: string;
}

export interface Snapshot {
  business: Business;
  members: Member[];
  vehicles: Vehicle[];
  payments: Payment[];
  expenses: Expense[];
  waivers: Waiver[];
}

export type NewPayment = Pick<
  Payment,
  'vehicleId' | 'weekDue' | 'amount' | 'paidOn' | 'method' | 'note' | 'receipt'
> &
  Partial<Pick<Payment, 'status' | 'source' | 'reference' | 'sharedAt' | 'receiptHash'>>;

export type NewExpense = Pick<
  Expense,
  'vehicleId' | 'category' | 'amount' | 'spentOn' | 'note' | 'receipt' | 'deductedFromWeek'
> &
  Partial<Pick<Expense, 'status' | 'receiptHash'>>;

export type NewVehicle = Pick<
  Vehicle,
  'name' | 'plate' | 'firstDueDate' | 'rates' | 'graceDays' | 'purchaseCost' | 'managerId'
>;

/** One recorded change, kept so nobody can quietly alter the books. */
export interface AuditEntry {
  id: string;
  table: string;
  rowId: string;
  action: 'insert' | 'update' | 'delete';
  /** The member who made the change, when known. */
  actorMemberId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  at: string;
}

/**
 * Payments the manager records must carry a receipt photo. Payments the owner
 * enters (cash, corrections, past weeks) don't need one.
 */
export function receiptRequired(source: PaymentSource): boolean {
  return source === 'app';
}
