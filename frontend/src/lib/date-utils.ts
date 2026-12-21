// SPDX-License-Identifier: AGPL-3.0-or-later

export function formatDate(date: Date): string {
  // Local calendar date (YYYY-MM-DD). Avoid toISOString(), which converts to
  // UTC and shifts the day for positive timezones (e.g. UTC+2 → previous day).
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDate(str: string): Date {
  const [year, month, day] = str.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function today(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function yesterday(): Date {
  const d = today();
  d.setDate(d.getDate() - 1);
  return d;
}

export function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

/** Whole days from a to b, whatever the clock changes in between. */
export function daysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

export function isToday(date: Date): boolean {
  return isSameDay(date, today());
}

export function monthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/** « 3–9 janvier » or « 26 déc. – 2 janv. », in the reader's language, never with the year. */
export function formatRange(from: string, to: string, locale: string): string {
  if (from.slice(0, 7) === to.slice(0, 7)) {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).formatRange(parseDate(from), parseDate(to));
  }
  const short = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
  return `${short.format(parseDate(from))} – ${short.format(parseDate(to))}`;
}
