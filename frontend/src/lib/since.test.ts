// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '../i18n';
import { sinceText } from './space';

describe('sinceText', () => {
  afterEach(() => { vi.useRealTimers(); });

  it.each([
    ['2026-12-21', '21 décembre 2026'],
    ['2026-12-20', '20 décembre 2026 (1 jour)'],
    ['2026-11-30', '30 novembre 2026 (3 semaines)'],
    ['2026-06-21', '21 juin 2026 (6 mois)'],
  ])('%s → %s', (iso, text) => {
    vi.useFakeTimers({ now: new Date(2026, 11, 21, 9) });
    expect(sinceText(i18n.getFixedT('fr', 'space'), 'fr', iso)).toBe(text);
  });
});
