// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { calendarView } from './calendar';

const at = (query: string) => calendarView(new URLSearchParams(query), '2026-12-21');

describe('calendarView', () => {
  it('opens on today without parameters', () => {
    expect(at('')).toEqual({ year: 2026, month: 11, day: '2026-12-21' });
  });
  it('keeps the browsed month and the tapped day', () => {
    expect(at('month=2026-06&day=2026-06-12')).toEqual({ year: 2026, month: 5, day: '2026-06-12' });
  });
  it('lets the month move without the day', () => {
    expect(at('month=2025-01')).toEqual({ year: 2025, month: 0, day: '2026-12-21' });
  });
  it('ignores malformed values', () => {
    expect(at('month=2026-13&day=hier')).toEqual({ year: 2026, month: 11, day: '2026-12-21' });
  });
});
