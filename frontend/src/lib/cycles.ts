// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Cycle } from '../api/client';
import { MAX_CYCLE_LENGTH, MIN_CYCLE_LENGTH } from './cycle-engine';
import { addDays, formatDate, parseDate } from './date-utils';

/** Longest period accepted (mirrors MAX_PERIOD_DURATION in cycle_engine.py). */
export const MAX_PERIOD_DAYS = 14;

/** Last day (included) of a period of `duration` days. */
export const periodEndDate = (start: string, duration: number): string =>
  formatDate(addDays(parseDate(start), duration - 1));

/** The cycle in progress: the last entered start, still open. */
export const currentCycle = (cycles: Cycle[]): Cycle | null =>
  cycles.find((c) => c.source === 'confirmed' && c.end_date === null) ?? null;

/** Past cycles, most recent first (a declared cycle length alone isn't a cycle). */
export const pastCycles = (cycles: Cycle[]): Cycle[] =>
  cycles.filter((c) => c.end_date !== null && c.cycle_length !== null);

export interface Stat {
  average: number;
  min: number;
  max: number;
  count: number;
}

function stat(values: number[]): Stat | null {
  if (values.length === 0) return null;
  return {
    average: Math.round(values.reduce((a, b) => a + b, 0) / values.length),
    min: Math.min(...values),
    max: Math.max(...values),
    count: values.length,
  };
}

/** Only what was entered counts: no presumed duration, no filled-in cycle. */
export function cycleStats(cycles: Cycle[]): { cycle: Stat | null; period: Stat | null } {
  return {
    cycle: stat(
      cycles
        .filter((c) => c.length_known)
        .map((c) => c.cycle_length!)
        .filter((n) => n >= MIN_CYCLE_LENGTH && n <= MAX_CYCLE_LENGTH),
    ),
    period: stat(cycles.filter((c) => c.period_known).map((c) => c.period_duration!)),
  };
}
