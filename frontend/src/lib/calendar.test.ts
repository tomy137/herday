// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import type { CalendarDay } from '../api/client';
import { inSamePhaseStretch } from './calendar';

const day = (n: number, phase: string | null) => ({ date: `2026-12-${String(n).padStart(2, '0')}`, phase }) as CalendarDay;
// 1-5 menstruation, 6-8 post-menstrual, then menstruation again from the 9th.
const days = [1, 2, 3, 4, 5].map((n) => day(n, 'menstruation'))
  .concat([6, 7, 8].map((n) => day(n, 'post_menstrual')))
  .concat([9, 10].map((n) => day(n, 'menstruation')));

describe('inSamePhaseStretch', () => {
  it('is true inside the same run, either direction', () => {
    expect(inSamePhaseStretch(days, '2026-12-03', '2026-12-05', 'menstruation')).toBe(true);
    expect(inSamePhaseStretch(days, '2026-12-05', '2026-12-01', 'menstruation')).toBe(true);
  });

  it('is false for the same phase in another cycle', () => {
    expect(inSamePhaseStretch(days, '2026-12-03', '2026-12-10', 'menstruation')).toBe(false);
  });

  it('is false when a date is outside the month shown', () => {
    expect(inSamePhaseStretch(days, '2026-11-30', '2026-12-02', 'menstruation')).toBe(false);
  });
});
