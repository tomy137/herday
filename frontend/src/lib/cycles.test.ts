// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import type { Cycle } from '../api/client';
import { currentCycle, cycleStats, pastCycles, periodEndDate } from './cycles';
import { curvePeriod, zoneBounds } from './zones';
import { zoneEndsIn } from '../constants/phases';

const cycle = (start: string, over: Partial<Cycle>): Cycle => ({
  id: start, start_date: start, end_date: '2026-12-31', period_duration: 5, period_known: false,
  cycle_length: 28, length_known: true, source: 'confirmed', confidence: 1, created_at: start, ...over,
});

const CYCLES = [
  cycle('2026-12-10', { end_date: null, cycle_length: null, length_known: false }),
  cycle('2026-11-12', { source: 'inferred', length_known: false, period_duration: null }),
  cycle('2026-10-15', { length_known: false, period_duration: 7, period_known: true }),
  cycle('2026-09-15', { cycle_length: 30, period_duration: 4, period_known: true }),
  cycle('2026-08-20', { cycle_length: 26 }),
  cycle('2026-08-01', { end_date: null, source: 'inferred', length_known: false }),
];

describe('cycles', () => {
  it('last day of the period is included, across months', () => {
    expect(periodEndDate('2026-11-28', 5)).toBe('2026-12-02');
    expect(periodEndDate('2026-11-28', 1)).toBe('2026-11-28');
  });

  it('splits current and past cycles', () => {
    expect(currentCycle(CYCLES)?.start_date).toBe('2026-12-10');
    expect(pastCycles(CYCLES)).toHaveLength(4);
  });

  it('averages only what was entered', () => {
    const { cycle: c, period } = cycleStats(CYCLES);
    expect(c).toEqual({ average: 28, min: 26, max: 30, count: 2 });
    expect(period).toEqual({ average: 6, min: 4, max: 7, count: 2 });
    expect(cycleStats([])).toEqual({ cycle: null, period: null });
  });
});

describe('period length in the drawings', () => {
  it('moves the end of Nuit and the start of Aube, nothing else', () => {
    const a = zoneBounds(28, 5);
    const b = zoneBounds(28, 7);
    expect([a.aube![0], b.aube![0]]).toEqual([6, 8]);
    expect(b.jour).toEqual(a.jour);
    expect(b.crepuscule).toEqual(a.crepuscule);
  });

  it('keeps the curves in order when a long period meets ovulation', () => {
    expect(curvePeriod(28, 5)).toBe(5);
    expect(curvePeriod(21, 10)).toBe(5);
  });

  it('counts the next period, not this one, before it starts', () => {
    expect(zoneEndsIn('pre_menstrual', 2, 4)).toBe(6);
    expect(zoneEndsIn('menstruation', 2, 4)).toBe(2);
  });
});
