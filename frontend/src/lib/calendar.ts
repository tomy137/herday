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
