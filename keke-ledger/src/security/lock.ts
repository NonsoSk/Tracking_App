/**
 * App lock: a 6-digit PIN, and optionally the phone's fingerprint or face
 * unlock. Lives only on this device. The PIN itself is never stored, only a
 * slow salted hash of it (PBKDF2-SHA-256), so reading the phone's storage
 * doesn't reveal it.
 */

const KEY = 'keke-ledger:lock:v1';
const ITERATIONS = 210_000;
/** Wrong PINs in a row before the app signs out (online) or erases itself (this phone only). */
export const MAX_ATTEMPTS = 10;

export interface LockSettings {
  salt: string;
  hash: string;
  iterations: number;
  /** WebAuthn credential for fingerprint/face unlock, if turned on. */
  credentialId: string | null;
  /** Lock again after the app has been in the background this long. */
  timeoutSec: number;
  failed: number;
  blockedUntil: number;
}

let memory: LockSettings | null = null;

function read(): LockSettings | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as LockSettings;
    return null;
  } catch {
    return memory;
  }
}

function write(s: LockSettings | null) {
  memory = s;
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* memory copy holds it for this visit */
  }
}

const enc = new TextEncoder();

function toB64(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s);
}

function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function random(n: number): Uint8Array<ArrayBuffer> {
  const u = new Uint8Array(new ArrayBuffer(n));
  crypto.getRandomValues(u);
  return u;
}

async function derive(pin: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return toB64(bits);
}

function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function lockSettings(): LockSettings | null {
  return read();
}

export function hasPin(): boolean {
  return read() !== null;
}

export function isValidPin(pin: string): boolean {
  if (!/^\d{6}$/.test(pin)) return false;
  // Refuse the PINs people guess first.
  if (/^(\d)\1{5}$/.test(pin)) return false;
  if ('0123456789'.includes(pin) || '9876543210'.includes(pin)) return false;
  return true;
}

export async function setPin(pin: string): Promise<void> {
  if (!isValidPin(pin)) throw new Error('Choose 6 digits that aren’t all the same or in a row.');
  const prev = read();
  const salt = random(16);
  write({
    salt: toB64(salt),
    hash: await derive(pin, salt, ITERATIONS),
    iterations: ITERATIONS,
    credentialId: prev?.credentialId ?? null,
    timeoutSec: prev?.timeoutSec ?? 60,
    failed: 0,
    blockedUntil: 0,
  });
}

export type PinCheck =
  | { result: 'ok' }
  | { result: 'wrong'; attemptsLeft: number }
  | { result: 'blocked'; waitSec: number }
  /** Too many wrong PINs: the caller must sign out or erase. */
  | { result: 'reset' };

export async function verifyPin(pin: string, now = Date.now()): Promise<PinCheck> {
  const s = read();
  if (!s) return { result: 'ok' };
  if (s.blockedUntil > now) return { result: 'blocked', waitSec: Math.ceil((s.blockedUntil - now) / 1000) };
  const hash = await derive(pin, fromB64(s.salt), s.iterations);
  if (sameString(hash, s.hash)) {
    write({ ...s, failed: 0, blockedUntil: 0 });
    return { result: 'ok' };
  }
  const failed = s.failed + 1;
  if (failed >= MAX_ATTEMPTS) {
    write({ ...s, failed });
    return { result: 'reset' };
  }
  // Every 5th wrong PIN makes the next try wait a minute.
  const blockedUntil = failed % 5 === 0 ? now + 60_000 : 0;
  write({ ...s, failed, blockedUntil });
  if (blockedUntil) return { result: 'blocked', waitSec: 60 };
  return { result: 'wrong', attemptsLeft: MAX_ATTEMPTS - failed };
}

export function clearLock() {
  write(null);
}

export function setLockTimeout(sec: number) {
  const s = read();
  if (s) write({ ...s, timeoutSec: sec });
}

// ── Fingerprint / face unlock (WebAuthn platform authenticator) ──

export async function biometricSupported(): Promise<boolean> {
  try {
    return (
      typeof window !== 'undefined' &&
      'PublicKeyCredential' in window &&
      (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
    );
  } catch {
    return false;
  }
}

export function biometricEnabled(): boolean {
  return Boolean(read()?.credentialId);
}

/** Registers this phone's fingerprint/face unlock for the app. */
export async function enableBiometric(label: string): Promise<void> {
  const s = read();
  if (!s) throw new Error('Set a PIN first.');
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { name: 'Keke Ledger' },
      user: { id: random(16), name: label, displayName: label },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error('Fingerprint unlock wasn’t set up.');
  write({ ...s, credentialId: toB64(cred.rawId) });
}

export function disableBiometric() {
  const s = read();
  if (s) write({ ...s, credentialId: null });
}

/** Asks for the fingerprint/face. Resolves true when the phone confirms it's the owner of this phone. */
export async function unlockWithBiometric(): Promise<boolean> {
  const s = read();
  if (!s?.credentialId) return false;
  try {
    const got = await navigator.credentials.get({
      publicKey: {
        challenge: random(32),
        allowCredentials: [{ type: 'public-key', id: fromB64(s.credentialId) }],
        userVerification: 'required',
        timeout: 60_000,
      },
    });
    if (!got) return false;
    write({ ...s, failed: 0, blockedUntil: 0 });
    return true;
  } catch {
    return false;
  }
}
