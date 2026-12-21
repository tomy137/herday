// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { canForecastPeriod, isHormonal } from './contraception';

describe('contraception', () => {
  it('predicts the period without hormones, or when a break schedules it', () => {
    for (const c of [null, 'non', 'inconnu', 'pilule_combinee'] as const) expect(canForecastPeriod(c), String(c)).toBe(true);
    for (const c of ['oui', 'pilule_progestative', 'sterilet_hormonal', 'implant'] as const) {
      expect(isHormonal(c)).toBe(true);
      expect(canForecastPeriod(c), c).toBe(false);
    }
  });
});
