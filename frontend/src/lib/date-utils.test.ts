// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { formatRange } from './date-utils';

describe('formatRange', () => {
  it('names the month once within a month', () => {
    expect(formatRange('2027-01-09', '2027-01-15', 'fr').match(/janvier/g)).toHaveLength(1);
  });
  it('never shows the year, even across New Year', () => {
    expect(formatRange('2026-12-26', '2027-01-02', 'fr')).toBe('26 déc. – 2 janv.');
  });
});
