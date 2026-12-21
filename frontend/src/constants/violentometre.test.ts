// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { concernOf, VIOLENTOMETRE_ITEMS, zoneOfItem } from './violentometre';
import fr from '../i18n/locales/fr/space.json';

describe('violentomètre', () => {
  it('has 5 green, 10 orange and 8 red situations, all with a text', () => {
    const items = Array.from({ length: VIOLENTOMETRE_ITEMS }, (_, i) => i + 1);
    const count = (z: string) => items.filter((i) => zoneOfItem(i) === z).length;
    expect([count('green'), count('orange'), count('red')]).toEqual([5, 10, 8]);
    expect(Object.keys(fr.wellbeing.items)).toEqual(items.map(String));
  });

  it('offers help according to the zone', () => {
    expect([concernOf(1, true), concernOf(1, false)]).toEqual(['none', 'talk']);
    expect([concernOf(6, false), concernOf(6, true)]).toEqual(['none', 'talk']);
    expect([concernOf(18, false), concernOf(18, true)]).toEqual(['none', 'help']);
  });
});
