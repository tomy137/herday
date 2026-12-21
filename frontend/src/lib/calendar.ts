// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CalendarDay } from '../api/client';

/**
 * True when `day` and `today` lie in the same unbroken run of `phase` in the
 * month's days: the same phase of another cycle is not « now ».
 */
export function inSamePhaseStretch(days: CalendarDay[], today: string, day: string, phase: string): boolean {
  const a = days.findIndex((d) => d.date === today);
  const b = days.findIndex((d) => d.date === day);
  if (a < 0 || b < 0) return false;
  return days.slice(Math.min(a, b), Math.max(a, b) + 1).every((d) => d.phase === phase);
}

export interface CalendarView {
  year: number;
  /** 0-based, like Date. */
  month: number;
  /** ISO day whose card is shown. */
  day: string;
}

/** Month and day on screen, kept in the URL (`?month=2026-06&day=2026-06-12`) so
 *  that coming back from a note lands on the same place. Today when absent. */
export function calendarView(params: URLSearchParams, todayStr: string): CalendarView {
  const dayParam = params.get('day') ?? '';
  const day = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(dayParam) ? dayParam : todayStr;
  const monthParam = params.get('month') ?? '';
  const key = /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam) ? monthParam : day.slice(0, 7);
  return { year: Number(key.slice(0, 4)), month: Number(key.slice(5)) - 1, day };
}
