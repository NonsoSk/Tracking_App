import type {
  AuditEntry,
  Business,
  Expense,
  ISODate,
  Member,
  NewExpense,
  NewPayment,
  NewVehicle,
  Payment,
  Snapshot,
  Vehicle,
} from '../domain/types';

/** What the first screen needs to know before showing the app. */
export type LoadResult =
  | { status: 'ready'; snapshot: Snapshot; me: Member }
  /** Nothing is set up on this device yet (demo), or nobody is signed in (cloud). */
  | { status: 'signed-out' }
  /** Signed in, but not part of any business yet (cloud). */
  | { status: 'no-business' }
  /** Signed in with a password, but two-step sign-in is on and the code hasn't been entered. */
  | { status: 'needs-mfa' };

/** Details collected by the first-time setup form. */
export interface SetupInput {
  businessName: string;
  ownerName: string;
  /** The owner's WhatsApp number, where receipts are sent. */
  ownerPhone: string;
  payoutLabel: string;
  vehicleName: string;
  plate: string;
  firstDueDate: ISODate;
  weeklyAmount: number;
  purchaseCost: number;
  managerName: string;
  managerPhone: string;
}

/** Saved on the device but not yet sent, because the phone was offline. */
export const OFFLINE_MESSAGE = 'Saved on this phone. It will send when you are back online.';

export class OfflineError extends Error {
  /** The record that was kept on the phone, so it can still be changed before it goes up. */
  record: unknown;
  constructor(record?: unknown) {
    super(OFFLINE_MESSAGE);
    this.record = record;
  }
}

export interface Backend {
  readonly mode: 'demo' | 'cloud';
  load(): Promise<LoadResult>;
  /** Calls back when data changes elsewhere (another tab or the other person's phone). */
  onRemoteChange(fn: () => void): () => void;

  setup(input: SetupInput): Promise<void>;

  addPayment(input: NewPayment, me: Member, businessId: string): Promise<Payment>;
  /** Many payments at once, e.g. past weeks entered by the owner. */
  addPayments(inputs: NewPayment[], me: Member, businessId: string): Promise<void>;
  updatePayment(id: string, patch: Partial<Payment>): Promise<void>;
  deletePayment(id: string): Promise<void>;

  addExpense(input: NewExpense, me: Member, businessId: string): Promise<Expense>;
  updateExpense(id: string, patch: Partial<Expense>): Promise<void>;
  deleteExpense(id: string): Promise<void>;

  setWaiver(businessId: string, vehicleId: string, weekDue: ISODate, reason: string | null): Promise<void>;

  updateBusiness(id: string, patch: Partial<Pick<Business, 'name' | 'payoutLabel'>>): Promise<void>;
  addVehicle(businessId: string, input: NewVehicle): Promise<void>;
  updateVehicle(id: string, patch: Partial<Vehicle>): Promise<void>;
  addMember(businessId: string, name: string, phone: string | null): Promise<Member>;
  updateMember(id: string, patch: Partial<Pick<Member, 'name' | 'phone' | 'payerNames'>>): Promise<void>;

  /** Stores a photo and returns a reference to keep on the payment or expense. */
  saveReceipt(businessId: string, photo: Blob): Promise<string>;
  /** Turns a stored reference into something an <img> can show. */
  receiptSrc(ref: string): Promise<string>;
  /** A private link to the photo that works for 30 days, to send with a message. Null where photos aren't online. */
  receiptShareLink(ref: string): Promise<string | null>;

  /** A link the manager opens once on their phone. Null where there are no accounts (demo). */
  inviteLink(memberId: string): Promise<string | null>;
  /** Signs out whichever phone is using this person's access (lost or changed phone). */
  revokeAccess(memberId: string): Promise<void>;
  /** Every change to the books, newest first. Owners only. */
  auditLog(businessId: string): Promise<AuditEntry[]>;
  /** Deletes the signed-in account; for an owner, the whole business too. */
  deleteAccount(businessId: string): Promise<void>;
  signOut(): Promise<void>;
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  // Fallback for very old browsers: a v4-shaped random id.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function nowISO(): string {
  return new Date().toISOString();
}

/** Thrown when a receipt photo was already used for another payment or expense. */
export const DUPLICATE_RECEIPT = 'This receipt was already used for another payment. Add the receipt for this one.';
