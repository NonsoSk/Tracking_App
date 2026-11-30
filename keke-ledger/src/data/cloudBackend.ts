import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { AuditEntry, Expense, Member, Payment, Snapshot, Vehicle } from '../domain/types';
import { type Backend, type LoadResult, newId, OfflineError, type SetupInput } from './backend';

const OUTBOX_KEY = 'keke-ledger:outbox';
/** A receipt photo kept on the phone until it can be uploaded. */
const LOCAL = 'local:';

type Row = Record<string, unknown>;
interface OutboxItem {
  table: 'payments' | 'expenses';
  row: Row;
}

const toSnake = (o: Row): Row =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), v]));
const toCamel = <T,>(o: Row): T =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()), v])) as T;

function isNetworkError(error: { message?: string } | null | undefined): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  return /failed to fetch|networkerror|load failed|network request failed/i.test(error?.message ?? '');
}

function readOutbox(): OutboxItem[] {
  try {
    return JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '[]') as OutboxItem[];
  } catch {
    return [];
  }
}

function writeOutbox(items: OutboxItem[]) {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
  } catch {
    /* nothing more we can do */
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(url: string): Promise<Blob> {
  return (await fetch(url)).blob();
}

/** Shared online data through Supabase: both phones see the same records. */
export class CloudBackend implements Backend {
  readonly mode = 'cloud' as const;
  readonly sb: SupabaseClient;
  private channel: RealtimeChannel | null = null;
  private watching: string | null = null;
  private listeners = new Set<() => void>();
  private recoveryListeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** True after the owner opens a password-reset link from their email. */
  recovering = false;

  constructor(url: string, key: string) {
    this.sb = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } });
    window.addEventListener('online', () => void this.flush().then((sent) => sent && this.emit()));
    this.sb.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        this.recovering = true;
        this.recoveryListeners.forEach((fn) => fn());
      }
    });
  }

  private emit() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.listeners.forEach((fn) => fn()), 250);
  }

  onRemoteChange(fn: () => void) {
    this.listeners.add(fn);
    const off = this.sb.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') this.emit();
    });
    return () => {
      this.listeners.delete(fn);
      off.data.subscription.unsubscribe();
    };
  }

  onRecovery(fn: () => void) {
    this.recoveryListeners.add(fn);
    return () => this.recoveryListeners.delete(fn);
  }

  // ── Accounts ──

  async signUp(email: string, password: string): Promise<'signed-in' | 'confirm-email'> {
    const { data, error } = await this.sb.auth.signUp({ email, password, options: { emailRedirectTo: this.appUrl() } });
    if (error) throw error;
    return data.session ? 'signed-in' : 'confirm-email';
  }

  async signIn(email: string, password: string) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }

  async requestPasswordReset(email: string) {
    const { error } = await this.sb.auth.resetPasswordForEmail(email, { redirectTo: this.appUrl() });
    if (error) throw error;
  }

  async setNewPassword(password: string) {
    const { error } = await this.sb.auth.updateUser({ password });
    if (error) throw error;
    this.recovering = false;
  }

  async signOut() {
    await this.sb.auth.signOut();
  }

  private appUrl() {
    return `${window.location.origin}${window.location.pathname}`;
  }

  async previewInvite(code: string): Promise<{ businessName: string; memberName: string } | null> {
    const { data, error } = await this.sb.rpc('invite_preview', { p_code: code });
    if (error) throw error;
    const row = (data as { business_name: string; member_name: string }[])[0];
    return row ? { businessName: row.business_name, memberName: row.member_name } : null;
  }

  /** The manager's phone joins without an email or password: the link is the key. */
  async acceptInvite(code: string) {
    const { data } = await this.sb.auth.getSession();
    if (!data.session) {
      const { error } = await this.sb.auth.signInAnonymously();
      if (error) throw error;
    }
    const { error } = await this.sb.rpc('accept_invite', { p_code: code });
    if (error) throw error;
  }

  async inviteLink(memberId: string) {
    const { data, error } = await this.sb.rpc('create_invite', { p_member_id: memberId });
    if (error) throw error;
    const url = new URL(window.location.href);
    url.search = `?join=${data as string}`;
    url.hash = '';
    return url.toString();
  }

  async revokeAccess(memberId: string) {
    const { error } = await this.sb.from('members').update({ user_id: null }).eq('id', memberId);
    if (error) throw error;
  }

  async setup(input: SetupInput) {
    const { error } = await this.sb.rpc('create_business', {
      p_name: input.businessName.trim(),
      p_owner_name: input.ownerName.trim() || 'Owner',
      p_owner_phone: input.ownerPhone.trim(),
      p_payout_label: input.payoutLabel.trim(),
      p_vehicle_name: input.vehicleName.trim() || 'Keke 1',
      p_plate: input.plate.trim(),
      p_first_due: input.firstDueDate,
      p_weekly_amount: input.weeklyAmount,
      p_purchase_cost: input.purchaseCost,
      p_manager_name: input.managerName.trim(),
      p_manager_phone: input.managerPhone.trim(),
    });
    if (error) throw error;
  }

  async deleteAccount(businessId: string) {
    // Remove receipt photos first; the database can't delete stored files itself.
    const bucket = this.sb.storage.from('receipts');
    for (;;) {
      const { data, error } = await bucket.list(businessId, { limit: 1000 });
      if (error || !data?.length) break;
      const { error: rmError } = await bucket.remove(data.map((f) => `${businessId}/${f.name}`));
      if (rmError) break;
    }
    const { error } = await this.sb.rpc('delete_account');
    if (error) throw error;
    writeOutbox([]);
    await this.sb.auth.signOut();
  }

  // ── Reading ──

  private async all(table: string, businessId: string): Promise<Row[]> {
    const out: Row[] = [];
    const page = 1000;
    for (let from = 0; ; from += page) {
      const { data, error } = await this.sb
        .from(table)
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: true })
        .range(from, from + page - 1);
      if (error) throw error;
      out.push(...(data as Row[]));
      if (!data || data.length < page) return out;
    }
  }

  async load(): Promise<LoadResult> {
    const { data } = await this.sb.auth.getSession();
    const session = data.session;
    if (!session) return { status: 'signed-out' };
    const aal = await this.sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal.data && aal.data.nextLevel === 'aal2' && aal.data.currentLevel !== 'aal2') return { status: 'needs-mfa' };
    await this.flush();

    const mine = await this.sb.from('members').select('*').eq('user_id', session.user.id);
    if (mine.error) throw mine.error;
    if (!mine.data.length) return { status: 'no-business' };
    const rows = mine.data as Row[];
    const meRow = rows.find((r) => r.role === 'owner') ?? rows[0];
    const me = toCamel<Member>(meRow);
    const b = me.businessId;

    const [biz, members, vehicles, costs, payments, expenses, waivers] = await Promise.all([
      this.sb.from('businesses').select('*').eq('id', b).single(),
      this.all('members', b),
      this.all('vehicles', b),
      me.role === 'owner' ? this.costs(b) : Promise.resolve([] as Row[]),
      this.all('payments', b),
      this.all('expenses', b),
      this.all('waivers', b),
    ]);
    if (biz.error) throw biz.error;

    const cost = new Map(costs.map((c) => [c.vehicle_id as string, Number(c.purchase_cost)]));
    const snapshot: Snapshot = {
      business: toCamel(biz.data as Row),
      members: members.map((m) => ({ ...toCamel<Member>(m), connected: m.user_id != null })),
      vehicles: vehicles.map((v) => ({ ...toCamel<Vehicle>(v), purchaseCost: cost.get(v.id as string) ?? 0 })),
      payments: payments.map((p) => toCamel<Payment>(p)),
      expenses: expenses.map((e) => toCamel<Expense>(e)),
      waivers: waivers.map((w) => toCamel(w)),
    };

    // Show anything still waiting to be sent from this phone.
    for (const item of readOutbox()) {
      if (item.row.business_id !== b) continue;
      if (item.table === 'payments' && !snapshot.payments.some((p) => p.id === item.row.id)) {
        snapshot.payments.push(toCamel<Payment>(item.row));
      }
      if (item.table === 'expenses' && !snapshot.expenses.some((e) => e.id === item.row.id)) {
        snapshot.expenses.push(toCamel<Expense>(item.row));
      }
    }

    this.watch(b);
    return { status: 'ready', snapshot, me };
  }

  private async costs(b: string): Promise<Row[]> {
    const { data, error } = await this.sb.from('vehicle_costs').select('*').eq('business_id', b);
    if (error) throw error;
    return data as Row[];
  }

  async auditLog(businessId: string): Promise<AuditEntry[]> {
    const { data, error } = await this.sb
      .from('audit_log')
      .select('*')
      .eq('business_id', businessId)
      .order('at', { ascending: false })
      .limit(300);
    if (error) throw error;
    return (data as Row[]).map((r) => ({
      id: String(r.id),
      table: r.table_name as string,
      rowId: r.row_id as string,
      action: r.action as AuditEntry['action'],
      actorMemberId: (r.actor_member as string | null) ?? null,
      before: r.old_row ? toCamel<Row>(r.old_row as Row) : null,
      after: r.new_row ? toCamel<Row>(r.new_row as Row) : null,
      at: r.at as string,
    }));
  }

  private watch(businessId: string) {
    if (this.watching === businessId) return;
    void this.channel?.unsubscribe();
    this.watching = businessId;
    const ch = this.sb.channel(`business:${businessId}`);
    for (const table of ['payments', 'expenses', 'waivers', 'vehicles', 'members']) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `business_id=eq.${businessId}` }, () =>
        this.emit(),
      );
    }
    ch.subscribe();
    this.channel = ch;
  }

  // ── Writing ──

  /** Uploads a photo kept on the phone and returns the stored reference. */
  private async uploadLocal(row: Row): Promise<Row> {
    const receipt = row.receipt;
    if (typeof receipt !== 'string' || !receipt.startsWith(LOCAL)) return row;
    const blob = await dataUrlToBlob(receipt.slice(LOCAL.length));
    const ref = await this.upload(row.business_id as string, blob);
    return { ...row, receipt: ref };
  }

  private async upload(businessId: string, photo: Blob): Promise<string> {
    const path = `${businessId}/${newId()}.jpg`;
    const { error } = await this.sb.storage.from('receipts').upload(path, photo, { contentType: 'image/jpeg', upsert: false });
    if (error) throw error;
    return `storage:${path}`;
  }

  /** Sends anything saved while offline. Returns how many went through. */
  async flush(): Promise<number> {
    const items = readOutbox();
    if (!items.length) return 0;
    const left: OutboxItem[] = [];
    let sent = 0;
    for (const item of items) {
      try {
        const row = await this.uploadLocal(item.row);
        const { error } = await this.sb.from(item.table).upsert(row, { onConflict: 'id', ignoreDuplicates: true });
        if (!error) sent++;
        else if (isNetworkError(error)) left.push({ ...item, row });
        else console.warn('Dropped a queued record the server refused', error);
      } catch (e) {
        if (isNetworkError(e as Error)) left.push(item);
        else console.warn('Dropped a queued record', e);
      }
    }
    writeOutbox(left);
    return sent;
  }

  private async insertOrQueue(table: OutboxItem['table'], row: Row) {
    try {
      const ready = await this.uploadLocal(row);
      const { error } = await this.sb.from(table).insert(ready);
      if (!error) return;
      if (!isNetworkError(error)) throw error;
    } catch (e) {
      if (!isNetworkError(e as Error)) throw e;
    }
    writeOutbox([...readOutbox(), { table, row }]);
    throw new OfflineError();
  }

  /** Changes a record that hasn't left this phone yet. Returns false when it isn't queued. */
  private updateQueued(id: string, patch: Row): boolean {
    const items = readOutbox();
    const item = items.find((i) => i.row.id === id);
    if (!item) return false;
    Object.assign(item.row, toSnake(patch));
    writeOutbox(items);
    return true;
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
      createdAt: new Date().toISOString(),
    };
    if (payment.source === 'app' && !payment.receipt) throw new Error('Add a photo of the receipt first.');
    try {
      await this.insertOrQueue('payments', toSnake({ ...payment }));
    } catch (e) {
      throw e instanceof OfflineError ? new OfflineError(payment) : e;
    }
    return payment;
  }

  async addPayments(inputs: Parameters<Backend['addPayments']>[0], me: Member, businessId: string) {
    const rows = inputs.map((input) =>
      toSnake({
        id: newId(),
        businessId,
        ...input,
        status: input.status ?? 'confirmed',
        source: input.source ?? 'owner',
        reference: input.reference ?? null,
        sharedAt: null,
        recordedBy: me.id,
      }),
    );
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await this.sb.from('payments').insert(rows.slice(i, i + 200));
      if (error) throw error;
    }
  }

  async updatePayment(id: string, patch: Partial<Payment>) {
    if (this.updateQueued(id, patch as Row)) return;
    const { error } = await this.sb.from('payments').update(toSnake(patch)).eq('id', id);
    if (error) throw error;
  }

  async deletePayment(id: string) {
    if (this.dropQueued(id)) return;
    const { error } = await this.sb.from('payments').delete().eq('id', id);
    if (error) throw error;
  }

  async addExpense(input: Parameters<Backend['addExpense']>[0], me: Member, businessId: string) {
    const expense: Expense = {
      id: newId(),
      businessId,
      ...input,
      status: input.status ?? (me.role === 'owner' ? 'approved' : 'pending'),
      recordedBy: me.id,
      createdAt: new Date().toISOString(),
    };
    if (me.role !== 'owner' && !expense.receipt) throw new Error('Add a photo first.');
    try {
      await this.insertOrQueue('expenses', toSnake({ ...expense }));
    } catch (e) {
      throw e instanceof OfflineError ? new OfflineError(expense) : e;
    }
    return expense;
  }

  async updateExpense(id: string, patch: Partial<Expense>) {
    if (this.updateQueued(id, patch as Row)) return;
    const { error } = await this.sb.from('expenses').update(toSnake(patch)).eq('id', id);
    if (error) throw error;
  }

  async deleteExpense(id: string) {
    if (this.dropQueued(id)) return;
    const { error } = await this.sb.from('expenses').delete().eq('id', id);
    if (error) throw error;
  }

  private dropQueued(id: string): boolean {
    const items = readOutbox();
    const left = items.filter((i) => i.row.id !== id);
    writeOutbox(left);
    return left.length !== items.length;
  }

  async setWaiver(businessId: string, vehicleId: string, weekDue: string, reason: string | null) {
    const del = await this.sb.from('waivers').delete().eq('vehicle_id', vehicleId).eq('week_due', weekDue);
    if (del.error) throw del.error;
    if (reason === null) return;
    const { error } = await this.sb
      .from('waivers')
      .insert({ business_id: businessId, vehicle_id: vehicleId, week_due: weekDue, reason });
    if (error) throw error;
  }

  async updateBusiness(id: string, patch: Parameters<Backend['updateBusiness']>[1]) {
    const { error } = await this.sb.from('businesses').update(toSnake(patch)).eq('id', id);
    if (error) throw error;
  }

  async addVehicle(businessId: string, input: Parameters<Backend['addVehicle']>[1]) {
    const { purchaseCost, ...rest } = input;
    const id = newId();
    const { error } = await this.sb.from('vehicles').insert({ id, business_id: businessId, ...toSnake(rest) });
    if (error) throw error;
    const c = await this.sb.from('vehicle_costs').insert({ vehicle_id: id, business_id: businessId, purchase_cost: purchaseCost });
    if (c.error) throw c.error;
  }

  async updateVehicle(id: string, patch: Parameters<Backend['updateVehicle']>[1]) {
    const { purchaseCost, businessId, ...rest } = patch;
    if (Object.keys(rest).length) {
      const { error } = await this.sb.from('vehicles').update(toSnake(rest)).eq('id', id);
      if (error) throw error;
    }
    if (purchaseCost !== undefined) {
      const biz = businessId ?? (await this.sb.from('vehicles').select('business_id').eq('id', id).single()).data?.business_id;
      const { error } = await this.sb
        .from('vehicle_costs')
        .upsert({ vehicle_id: id, business_id: biz, purchase_cost: purchaseCost }, { onConflict: 'vehicle_id' });
      if (error) throw error;
    }
  }

  async addMember(businessId: string, name: string, phone: string | null) {
    const { data, error } = await this.sb
      .from('members')
      .insert({ business_id: businessId, name, phone, role: 'manager' })
      .select()
      .single();
    if (error) throw error;
    return toCamel<Member>(data as Row);
  }

  async updateMember(id: string, patch: Parameters<Backend['updateMember']>[1]) {
    const { error } = await this.sb.from('members').update(toSnake(patch)).eq('id', id);
    if (error) throw error;
  }

  /** Uploads the photo; with no signal, keeps it on the phone and uploads it later. */
  async saveReceipt(businessId: string, photo: Blob) {
    try {
      return await this.upload(businessId, photo);
    } catch (e) {
      if (!isNetworkError(e as Error)) throw e;
      return `${LOCAL}${await blobToDataUrl(photo)}`;
    }
  }

  async receiptShareLink(ref: string) {
    if (!ref.startsWith('storage:')) return null;
    const { data, error } = await this.sb.storage.from('receipts').createSignedUrl(ref.slice(8), 60 * 60 * 24 * 30);
    if (error) return null;
    return data.signedUrl;
  }

  // ── Two-step sign-in (authenticator app codes) ──

  async mfaState(): Promise<{ enabled: boolean; factorId: string | null }> {
    const { data, error } = await this.sb.auth.mfa.listFactors();
    if (error) throw error;
    const f = data.totp.find((x) => x.status === 'verified');
    return { enabled: Boolean(f), factorId: f?.id ?? null };
  }

  /** Starts setup: returns a QR code for the authenticator app and the key to type in by hand. */
  async mfaStart(): Promise<{ factorId: string; qr: string; secret: string }> {
    const { data: list } = await this.sb.auth.mfa.listFactors();
    for (const f of list?.all ?? []) {
      if (f.status !== 'verified') await this.sb.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error } = await this.sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Keke Ledger ${new Date().getFullYear()}` });
    if (error) throw error;
    return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
  }

  async mfaVerify(factorId: string, code: string) {
    const { error } = await this.sb.auth.mfa.challengeAndVerify({ factorId, code });
    if (error) throw error;
  }

  /** At sign-in, when two-step is on. */
  async mfaSignIn(code: string) {
    const { factorId } = await this.mfaState();
    if (!factorId) return;
    await this.mfaVerify(factorId, code);
  }

  async mfaDisable(factorId: string) {
    const { error } = await this.sb.auth.mfa.unenroll({ factorId });
    if (error) throw error;
  }

  async receiptSrc(ref: string) {
    if (ref.startsWith(LOCAL)) return ref.slice(LOCAL.length);
    if (!ref.startsWith('storage:')) return ref;
    const { data, error } = await this.sb.storage.from('receipts').createSignedUrl(ref.slice(8), 3600);
    if (error) throw error;
    return data.signedUrl;
  }
}
