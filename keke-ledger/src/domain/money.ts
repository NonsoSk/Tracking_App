const full = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 0 });

/** ₦60,000 */
export function naira(amount: number): string {
  const sign = amount < 0 ? '−' : '';
  return `${sign}₦${full.format(Math.abs(Math.round(amount)))}`;
}

/** ₦60k, ₦3.5m — for tight spaces like chart labels. */
export function nairaShort(amount: number): string {
  const sign = amount < 0 ? '−' : '';
  const a = Math.abs(amount);
  if (a >= 1_000_000) return `${sign}₦${trim(a / 1_000_000)}m`;
  if (a >= 1_000) return `${sign}₦${trim(a / 1_000)}k`;
  return `${sign}₦${Math.round(a)}`;
}

function trim(n: number): string {
  return n >= 100 ? String(Math.round(n)) : n.toFixed(1).replace(/\.0$/, '');
}

/** Reads what someone typed ("60,000", "₦ 60000", "60k") as a whole naira amount. */
export function parseAmount(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/[₦,\s]/g, '');
  if (!t) return null;
  const m = t.match(/^(\d+(?:\.\d+)?)(k|m)?$/);
  if (!m) return null;
  const mult = m[2] === 'k' ? 1_000 : m[2] === 'm' ? 1_000_000 : 1;
  return Math.round(parseFloat(m[1]) * mult);
}
