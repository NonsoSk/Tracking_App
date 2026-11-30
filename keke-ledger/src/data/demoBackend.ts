import { todayISO } from '../domain/dates';
import { createSampleSnapshot, SAMPLE_IDS } from '../domain/sample';
import type { AuditEntry, Expense, Member, Payment, Snapshot } from '../domain/types';
import { type Backend, DUPLICATE_RECEIPT, type LoadResult, newId, nowISO, type SetupInput } from './backend';

const KEY = 'keke-ledger:v1';

interface Saved {
  snapshot: Snapshot;
  meId: string;
  sample: boolean;
  log?: AuditEntry[];
}

/** localStorage can be missing or full; fall back to memory so the app still works. */
let memory: Saved | null = null;

function read(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Saved;
  } catch {
    /* blocked or corrupt: use memory */
  }
  return memory;
}

function write(saved: Saved | null) {
  memory = saved;
  try {
    if (saved) localStorage.setItem(KEY, JSON.stringify(saved));
    else localStorage.removeItem(KEY);
  } catch {
    /* quota or blocked: memory copy still holds it for this visit */
  }
}

/**
 * Keeps everything on this device. Used for the try-it-out version, and by an
 * owner who wants to track alone before setting up the online version.
 */
export class DemoBackend implements Backend {
  readonly mode = 'demo' as const;
  private listeners = new Set<() => void>();

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key === KEY) this.listeners.forEach((fn) => fn());
      });
    }
  }

  get isSample(): boolean {
    return read()?.sample ?? false;
  }

  async load(): Promise<LoadResult> {
    const saved = read();
    if (!saved) return { status: 'signed-out' };
    const me = saved.snapshot.members.find((m) => m.id === saved.meId) ?? saved.snapshot.members[0];
    return { status: 'ready', snapshot: saved.snapshot, me };
  }

  onRemoteChange(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Fills the app with half a year of made-up history. */
  loadSample() {
    write({ snapshot: createSampleSnapshot(todayISO()), meId: SAMPLE_IDS.owner, sample: true });
  }

  /** Lets one phone show both sides of the app while trying it out. */
  switchTo(memberId: string) {
    const saved = read();
    if (saved) write({ ...saved, meId: memberId });
  }

  reset() {
    write(null);
  }

  async setup(input: SetupInput) {
    const businessId = newId();
    const ownerId = newId();
    const managerId = input.managerName.trim() ? newId() : null;
    const created = nowISO();
    const members: Member[] = [
      { id: ownerId, businessId, name: input.ownerName.trim() || 'Owner', phone: input.ownerPhone.trim() || null, role: 'owner' },
    ];
    if (managerId) {
      members.push({
        id: managerId,
        businessId,
        name: input.managerName.trim(),
        phone: input.managerPhone.trim() || null,
        role: 'manager',
      });
    }
    write({
      sample: false,
      meId: ownerId,
      snapshot: {
        business: { id: businessId, name: input.businessName.trim(), payoutLabel: input.payoutLabel.trim(), createdAt: created },
        members,
        vehicles: [
          {
            id: newId(),
            businessId,
            name: input.vehicleName.trim() || 'Keke 1',
            plate: input.plate.trim() || null,
            firstDueDate: input.firstDueDate,
            rates: [{ from: input.firstDueDate, amount: input.weeklyAmount }],
            graceDays: 1,
            purchaseCost: input.purchaseCost,
            managerId,
            archived: false,
            createdAt: created,
          },
        ],
        payments: [],
        expenses: [],
        waivers: [],
      },
    });
  }

  /**
   * Applies a change and writes it to the history. `track` names the record
   * that changes so its before and after can be kept.
   */
  private change(fn: (s: Snapshot) => void, track?: { table: keyof Snapshot & string; id: string }) {
    const saved = read();
    if (!saved) throw new Error('Nothing is set up yet.');
    const snapshot = structuredClone(saved.snapshot);
    const find = (s: Snapshot) => {
      if (!track) return null;
      const t = s[track.table] as unknown;
      const rows = Array.isArray(t) ? (t as { id: string }[]) : [t as { id: string }];
      const row = rows.find((r) => r.id === track.id);
      return row ? (structuredClone(row) as unknown as Record<string, unknown>) : null;
    };
    const before = find(snapshot);
    fn(snapshot);
    const after = find(snapshot);
    let log = saved.log ?? [];
    if (track && JSON.stringify(before) !== JSON.stringify(after)) {
      const entry: AuditEntry = {
        id: newId(),
        table: track.table === 'business' ? 'businesses' : track.table,
        rowId: track.id,
        action: !before ? 'insert' : !after ? 'delete' : 'update',
        actorMemberId: saved.meId,
        before,
        after,
        at: nowISO(),
      };
      log = [entry, ...log].slice(0, 300);
    }
    write({ ...saved, snapshot, log });
  }

  async addPayment(input: Parameters<Backend['addPayment']>[0], me: Member, businessId: string) {
    const isOwner = me.role === 'owner';
    const payment: Payment = {
      id: newId(),
      businessId,
      ...input,
      status: input.status ?? (isOwner ? 'confirmed' : 'pending'),
      source: input.source ?? (isOwner ? 'owner' : 'app'),
      reference: input.reference ?? null,
      sharedAt: input.sharedAt ?? null,
      recordedBy: me.id,
      confirmedAt: null,
      createdAt: nowISO(),
    };
    if (payment.status === 'confirmed') payment.confirmedAt = nowISO();
    if (payment.source === 'app' && !payment.receipt) throw new Error('Add a photo of the receipt first.');
    if (payment.receiptHash && read()?.snapshot.payments.some((p) => p.receiptHash === payment.receiptHash)) {
      throw new Error(DUPLICATE_RECEIPT);
    }
    this.change((s) => s.payments.push(payment), { table: 'payments', id: payment.id });
    return payment;
  }

  async addPayments(inputs: Parameters<Backend['addPayments']>[0], me: Member, businessId: string) {
    for (const input of inputs) await this.addPayment(input, me, businessId);
  }

  async updatePayment(id: string, patch: Partial<Payment>) {
    this.change((s) => {
      const p = s.payments.find((x) => x.id === id);
      if (!p) return;
      Object.assign(p, patch);
      p.confirmedAt = p.status === 'confirmed' ? (p.confirmedAt ?? nowISO()) : null;
    }, { table: 'payments', id });
  }

  async deletePayment(id: string) {
    this.change((s) => {
      s.payments = s.payments.filter((p) => p.id !== id);
    }, { table: 'payments', id });
  }

  async addExpense(input: Parameters<Backend['addExpense']>[0], me: Member, businessId: string) {
    const expense: Expense = {
      id: newId(),
      businessId,
      ...input,
      status: input.status ?? (me.role === 'owner' ? 'approved' : 'pending'),
      recordedBy: me.id,
      createdAt: nowISO(),
    };
    if (me.role !== 'owner' && !expense.receipt) throw new Error('Add a photo first.');
    if (expense.receiptHash && read()?.snapshot.expenses.some((e) => e.receiptHash === expense.receiptHash)) {
      throw new Error(DUPLICATE_RECEIPT);
    }
    this.change((s) => s.expenses.push(expense), { table: 'expenses', id: expense.id });
    return expense;
  }

  async updateExpense(id: string, patch: Partial<Expense>) {
    this.change((s) => {
      const e = s.expenses.find((x) => x.id === id);
      if (e) Object.assign(e, patch);
    }, { table: 'expenses', id });
  }

  async deleteExpense(id: string) {
    this.change((s) => {
      s.expenses = s.expenses.filter((e) => e.id !== id);
    }, { table: 'expenses', id });
  }

  async setWaiver(businessId: string, vehicleId: string, weekDue: string, reason: string | null) {
    const existing = read()?.snapshot.waivers.find((w) => w.vehicleId === vehicleId && w.weekDue === weekDue);
    const id = existing?.id ?? newId();
    this.change((s) => {
      s.waivers = s.waivers.filter((w) => !(w.vehicleId === vehicleId && w.weekDue === weekDue));
      if (reason !== null) s.waivers.push({ id, businessId, vehicleId, weekDue, reason, createdAt: nowISO() });
    }, { table: 'waivers', id });
  }

  async updateBusiness(_id: string, patch: Parameters<Backend['updateBusiness']>[1]) {
    this.change((s) => Object.assign(s.business, patch), { table: 'business', id: _id });
  }

  async addVehicle(businessId: string, input: Parameters<Backend['addVehicle']>[1]) {
    const id = newId();
    this.change((s) => s.vehicles.push({ id, businessId, archived: false, createdAt: nowISO(), ...input }), { table: 'vehicles', id });
  }

  async updateVehicle(id: string, patch: Parameters<Backend['updateVehicle']>[1]) {
    this.change((s) => {
      const v = s.vehicles.find((x) => x.id === id);
      if (v) Object.assign(v, patch);
    }, { table: 'vehicles', id });
  }

  async addMember(businessId: string, name: string, phone: string | null) {
    const m: Member = { id: newId(), businessId, name, phone, role: 'manager' };
    this.change((s) => s.members.push(m), { table: 'members', id: m.id });
    return m;
  }

  async updateMember(id: string, patch: Parameters<Backend['updateMember']>[1]) {
    this.change((s) => {
      const m = s.members.find((x) => x.id === id);
      if (m) Object.assign(m, patch);
    }, { table: 'members', id });
  }

  async saveReceipt(_businessId: string, photo: Blob) {
    return await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(photo);
    });
  }

  async receiptSrc(ref: string) {
    return ref;
  }

  async receiptShareLink() {
    return null;
  }

  async inviteLink() {
    return null;
  }

  async revokeAccess() {
    /* No accounts on the on-device version. */
  }

  async auditLog() {
    return read()?.log ?? [];
  }

  async deleteAccount() {
    this.reset();
  }

  async signOut() {
    this.reset();
  }
}
