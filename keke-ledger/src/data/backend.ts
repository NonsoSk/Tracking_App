import type {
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
  | { status: 'no-business' };

/** Details collected by the first-time setup form. */
export interface SetupInput {
  businessName: string;
  ownerName: string;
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
  constructor() {
    super(OFFLINE_MESSAGE);
  }
}

export interface Backend {
  readonly mode: 'demo' | 'cloud';
  load(): Promise<LoadResult>;
  /** Calls back when data changes elsewhere (another tab or the other person's phone). */
  onRemoteChange(fn: () => void): () => void;

  setup(input: SetupInput): Promise<void>;

  addPayment(input: NewPayment, me: Member, businessId: string): Promise<Payment>;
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
  updateMember(id: string, patch: Partial<Pick<Member, 'name' | 'phone'>>): Promise<void>;

  /** Stores a photo and returns a reference to keep on the payment or expense. */
  saveReceipt(businessId: string, photo: Blob): Promise<string>;
  /** Turns a stored reference into something an <img> can show. */
  receiptSrc(ref: string): Promise<string>;

  /** A link the manager opens once on their phone. Null where there are no accounts (demo). */
  inviteLink(memberId: string): Promise<string | null>;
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
