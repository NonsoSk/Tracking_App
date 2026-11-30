import type { ISODate } from './types';

const DAY_MS = 86_400_000;

function toUTC(iso: ISODate): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms: number): ISODate {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Today's date on this device, as YYYY-MM-DD. */
export function todayISO(now: Date = new Date()): ISODate {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(iso: ISODate, days: number): ISODate {
  return fromUTC(toUTC(iso) + days * DAY_MS);
}

/** Whole days from a to b (positive when b is later). */
export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((toUTC(b) - toUTC(a)) / DAY_MS);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(iso: ISODate): number {
  return new Date(toUTC(iso)).getUTCDay();
}

/** The first date on or after `from` that falls on `day` (0 = Sunday). */
export function nextWeekday(from: ISODate, day: number): ISODate {
  const diff = (day - weekday(from) + 7) % 7;
  return addDays(from, diff);
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const fmt = (opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts });

const shortFmt = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const dayMonthFmt = fmt({ day: 'numeric', month: 'short' });
const longFmt = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const monthYearFmt = fmt({ month: 'long', year: 'numeric' });
const monthShortFmt = fmt({ month: 'short' });
const fullFmt = fmt({ day: 'numeric', month: 'short', year: 'numeric' });

/** "Sat 5 Dec" */
export const formatShort = (iso: ISODate) => shortFmt.format(toUTC(iso));
/** "5 Dec" */
export const formatDayMonth = (iso: ISODate) => dayMonthFmt.format(toUTC(iso));
/** "Saturday 5 December" */
export const formatLong = (iso: ISODate) => longFmt.format(toUTC(iso));
/** "December 2026" */
export const formatMonthYear = (iso: ISODate) => monthYearFmt.format(toUTC(iso));
/** "Dec" */
export const formatMonthShort = (iso: ISODate) => monthShortFmt.format(toUTC(iso));
/** "5 Dec 2026" */
export const formatFull = (iso: ISODate) => fullFmt.format(toUTC(iso));

/** "today", "yesterday", "in 3 days", "4 days ago", or a short date beyond a week. */
export function formatRelative(iso: ISODate, today: ISODate): string {
  const d = daysBetween(today, iso);
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d === -1) return 'yesterday';
  if (d > 1 && d < 7) return `in ${d} days`;
  if (d < -1 && d > -7) return `${-d} days ago`;
  return formatShort(iso);
}

/** "about 3 months", "about 1 year and 2 months", "5 weeks". */
export function formatDuration(weeks: number): string {
  if (weeks < 9) return `${weeks} week${weeks === 1 ? '' : 's'}`;
  const months = Math.round(weeks / 4.345);
  if (months < 12) return `about ${months} months`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const y = `${years} year${years === 1 ? '' : 's'}`;
  return rest ? `about ${y} and ${rest} month${rest === 1 ? '' : 's'}` : `about ${y}`;
}

export function monthKey(iso: ISODate): string {
  return iso.slice(0, 7);
}
