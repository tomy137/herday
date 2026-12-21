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

/** Recent cycles looked at for the health note. */
const NOTE_CYCLES = 6;

export type HealthNote = 'cycle_length' | 'cycle_gap' | 'period_length';

/**
 * Reference marks given to clinicians by Fehring 2006 (doi:10.1111/j.1552-6909.2006.00051.x):
 * cycles under 21 or over 35 days, more than 14 days between cycles, periods
 * over 8 days. Only entered values count, and a single odd cycle is ignored.
 */
export function healthNotes(cycles: Cycle[]): HealthNote[] {
  const lengths = cycles.filter((c) => c.length_known).map((c) => c.cycle_length!).slice(0, NOTE_CYCLES);
  const periods = cycles.filter((c) => c.period_known).map((c) => c.period_duration!).slice(0, NOTE_CYCLES);
  const notes: HealthNote[] = [];
  if (lengths.filter((n) => n < 21 || n > 35).length >= 2) notes.push('cycle_length');
  if (lengths.length >= 3 && Math.max(...lengths) - Math.min(...lengths) > 14) notes.push('cycle_gap');
  if (periods.filter((n) => n > 8).length >= 2) notes.push('period_length');
  return notes;
}

/** Key under common:period_end for the server's refusal of a period's dates. */
export function periodErrorKey(detail: string | null): string | null {
  const known: Record<string, string> = {
    'error.period_end_before_start': 'before_start',
    'error.period_end_too_late': 'too_late',
    'error.date_in_future': 'future',
    'error.date_too_old': 'too_old',
    'error.period_too_close': 'too_close',
  };
  return known[detail ?? ''] ?? null;
}
