import { addDays } from './dates';
import { payableWeeks, type VehicleLedger } from './ledger';
import { naira } from './money';
import type { ISODate, Member, Payment, Snapshot } from './types';

/** What could be read from a bank or wallet credit alert. */
export interface CreditAlert {
  isCredit: boolean;
  amount: number | null;
  sender: string | null;
  narration: string | null;
  reference: string | null;
  date: ISODate | null;
  balance: number | null;
}

const MONEY = String.raw`(?:NGN|N|₦)?\s*([\d,]+(?:\.\d{1,2})?)`;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Codes banks put in transfer descriptions that are never part of a name. */
const NOISE = new Set([
  'TRF', 'TRANSFER', 'FROM', 'TO', 'NIP', 'MOB', 'UTO', 'FT', 'FIP', 'POS', 'WEB', 'APP', 'USSD', 'OPAY', 'PALMPAY', 'MONIEPOINT',
  'KUDA', 'GTB', 'GTBANK', 'ACCESS', 'ZENITH', 'UBA', 'FIRST', 'BANK', 'FCMB', 'NG', 'NGN', 'CR', 'DR', 'REF', 'INWARD', 'OUTWARD',
  'MOBILE', 'ONLINE', 'INSTANT', 'PAYMENT', 'CREDIT', 'ALERT', 'LTD', 'LIMITED', 'MFB', 'PSB',
]);

function money(s: string | undefined): number | null {
  if (!s) return null;
  const n = Number(s.replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

function isoDate(y: number, m: number, d: number): ISODate | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function findDate(text: string): ISODate | null {
  let m = text.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  if (m) return isoDate(+m[1], +m[2], +m[3]);
  m = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/);
  if (m) return isoDate(+m[3], +m[2], +m[1]); // Nigeria writes day first
  m = text.match(/\b(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s,-]+(\d{2,4})\b/);
  if (m) {
    const mi = MONTHS.indexOf(m[2].toLowerCase());
    if (mi >= 0) return isoDate(+m[3], mi + 1, +m[1]);
  }
  return null;
}

/** "MUSA  abubakar" → "MUSA ABUBAKAR" */
function cleanName(s: string): string {
  return s
    .replace(/[^A-Za-z .'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function looksLikeName(segment: string): boolean {
  const words = cleanName(segment).split(' ').filter(Boolean);
  if (words.length < 2 || words.length > 5) return false;
  if (/\d/.test(segment)) return false;
  return words.filter((w) => !NOISE.has(w)).length >= 2;
}

/** Reads a credit alert from SMS, email or a wallet notification. Unknown formats give what they can. */
export function parseAlert(raw: string): CreditAlert {
  const text = raw.replace(/\r/g, '').trim();
  const flat = text.replace(/\s*\n\s*/g, ' | ');

  const credit = /\b(CR|credit(?:ed)?|received|inflow|deposit(?:ed)?)\b/i.test(flat);
  const debit = /\b(DR|debit(?:ed)?|withdraw(?:al|n)?|sent to)\b/i.test(flat);

  const amount =
    money(flat.match(new RegExp(String.raw`\b(?:cr\s*)?(?:amt|amount)\s*[:=]?\s*` + MONEY, 'i'))?.[1]) ??
    money(flat.match(new RegExp(String.raw`(?:received|credited with|credit of|credit(?: alert)?\s*[:\-]?)\s*` + MONEY, 'i'))?.[1]) ??
    // Any naira amount that isn't the balance.
    money([...flat.matchAll(/(?<!bal(?:ance)?\s*[:=]?\s*)(?:NGN|₦)\s*([\d,]+(?:\.\d{1,2})?)/gi)][0]?.[1]);

  const balance = money(flat.match(new RegExp(String.raw`bal(?:ance)?\s*[:=]?\s*` + MONEY, 'i'))?.[1]);

  let narration =
    flat.match(/\b(?:desc(?:ription)?|narration|remarks?|memo|purpose|details)\s*[:=]\s*(.+?)(?=\s*(?:\||avail|\bbal|\bdate|\btime|\bref|$))/i)?.[1]?.trim() ??
    null;
  if (!narration) {
    // Zenith-style lines like "NIP/MUSA ABUBAKAR/KEKE REMIT".
    narration =
      text
        .split('\n')
        .find((l) => (l.match(/\//g) ?? []).length >= 2 && !/bal|amt|acct/i.test(l) && l.split(/[/|]/).some(looksLikeName))
        ?.trim() ?? null;
  }

  let sender: string | null = null;
  const fromMatch = flat.match(/\bfrom\s*[:\-]?\s*([A-Za-z][A-Za-z .'-]{2,60}?)(?=\s*(?:[/|(.,]|\bref|\bremark|\bnarration|\bdesc|\bon\b|\bto\b|\bvia\b|$))/i);
  if (fromMatch && looksLikeName(fromMatch[1])) sender = cleanName(fromMatch[1]);
  if (!sender && narration) {
    const parts = narration.split(/[/|]/).map((p) => p.trim());
    const named = parts.filter(looksLikeName).sort((a, b) => b.length - a.length)[0];
    if (named) sender = cleanName(named).split(' ').filter((w) => !NOISE.has(w)).join(' ');
  }
  if (sender) sender = sender.split(' ').filter((w) => !NOISE.has(w)).join(' ') || null;

  const reference =
    flat.match(/\b(?:ref(?:erence)?(?:\s*(?:no|number|id))?|session\s*id|transaction\s*(?:id|no)|txn\s*id)\s*[:=#.]?\s*([A-Z0-9][A-Z0-9\-/]{5,})/i)?.[1] ??
    null;

  return {
    isCredit: credit && !(debit && !/\bCR\b|credit|received/i.test(flat)),
    amount,
    sender,
    narration,
    reference,
    date: findDate(flat),
    balance,
  };
}

/** A stable id for an alert, so the same alert can't be used twice. */
export function alertKey(a: CreditAlert): string | null {
  if (a.reference) return a.reference.toUpperCase();
  if (!a.amount || !a.date) return null;
  return `ALERT-${a.date}-${a.amount}-${(a.sender ?? '').replace(/\s+/g, '')}`.slice(0, 80);
}

export interface Check {
  ok: boolean;
  text: string;
}

export interface AlertMatch {
  vehicleId: string;
  vehicleName: string;
  weekDue: ISODate;
  /** A payment the manager recorded that this alert would confirm. Null means record a new one. */
  payment: Payment | null;
  expected: number;
  score: number;
  checks: Check[];
}

function tokens(s: string): string[] {
  return cleanName(s)
    .split(' ')
    .filter((w) => w.length >= 3 && !NOISE.has(w));
}

/** True when the alert's sender shares a real name with one of the names saved for the manager. */
export function senderMatches(sender: string | null, names: string[]): string | null {
  if (!sender) return null;
  const st = new Set(tokens(sender));
  for (const n of names) {
    if (tokens(n).some((t) => st.has(t))) return n;
  }
  return null;
}

const KEYWORDS = ['REMIT', 'REMITTANCE', 'KEKE', 'WEEKLY', 'WEEK', 'WK', 'TRICYCLE', 'NAPEP', 'BALANCE', 'PAYMENT'];

/**
 * Finds which remittance an alert most likely belongs to, with the reasons.
 * Doesn't decide anything: the owner confirms.
 */
export function matchAlert(
  alert: CreditAlert,
  snapshot: Snapshot,
  ledgers: VehicleLedger[],
  today: ISODate,
): { matches: AlertMatch[]; alreadyUsed: Payment | null } {
  const key = alertKey(alert);
  const alreadyUsed = key ? (snapshot.payments.find((p) => p.reference?.toUpperCase() === key) ?? null) : null;
  const matches: AlertMatch[] = [];
  const narr = cleanName(alert.narration ?? '');

  for (const l of ledgers) {
    const v = l.vehicle;
    const manager: Member | undefined = snapshot.members.find((m) => m.id === v.managerId);
    const names = [manager?.name ?? '', ...(manager?.payerNames ?? [])].filter(Boolean);
    const words = [...KEYWORDS, ...tokens(v.name), ...tokens(v.plate ?? ''), ...tokens(manager?.name ?? ''), ...tokens(snapshot.business.name)];

    const candidates: { weekDue: ISODate; payment: Payment | null; expected: number; start: ISODate; end: ISODate }[] = [];
    for (const p of l.pendingPayments) {
      candidates.push({ weekDue: p.weekDue, payment: p, expected: p.amount, start: addDays(p.paidOn, -2), end: addDays(p.paidOn, 3) });
    }
    for (const w of payableWeeks(l, today)) {
      if (w.pending > 0) continue;
      candidates.push({ weekDue: w.due, payment: null, expected: w.remaining, start: addDays(w.start, -1), end: addDays(w.graceEnd, 14) });
    }

    for (const c of candidates) {
      const checks: Check[] = [];
      let score = 0;
      if (alert.amount !== null && alert.amount === c.expected) {
        score += 45;
        checks.push({ ok: true, text: `Amount ${naira(alert.amount)} is what was expected` });
      } else {
        checks.push({ ok: false, text: `Amount is ${alert.amount ? naira(alert.amount) : 'unclear'}; expected ${naira(c.expected)}` });
      }
      const who = senderMatches(alert.sender, names);
      if (who) {
        score += 30;
        checks.push({ ok: true, text: `Sender ${alert.sender} matches “${who}”` });
      } else {
        checks.push({
          ok: false,
          text: alert.sender ? `Sender ${alert.sender} isn’t a name saved for ${manager?.name ?? 'the manager'}` : 'Sender name not found in the alert',
        });
      }
      const hit = words.find((w) => narr.split(' ').includes(w));
      if (hit) {
        score += 15;
        checks.push({ ok: true, text: `Description mentions “${hit.toLowerCase()}”` });
      } else if (alert.narration) {
        checks.push({ ok: false, text: 'Description doesn’t mention the remittance' });
      }
      if (alert.date && alert.date >= c.start && alert.date <= c.end) {
        score += 10;
        checks.push({ ok: true, text: 'Date fits this week' });
      } else if (alert.date) {
        checks.push({ ok: false, text: 'Date is outside this week' });
      }
      if (score >= 45) {
        matches.push({ vehicleId: v.id, vehicleName: v.name, weekDue: c.weekDue, payment: c.payment, expected: c.expected, score, checks });
      }
    }
  }
  matches.sort((a, b) => b.score - a.score || Number(Boolean(b.payment)) - Number(Boolean(a.payment)) || (a.weekDue < b.weekDue ? -1 : 1));
  return { matches, alreadyUsed };
}
