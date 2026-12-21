// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { CHOICE_GROUPS, STUDIES } from '../constants/studies';
import fr from '../i18n/locales/fr/evidence.json';

const choices = CHOICE_GROUPS.flatMap((g) => g.choices);

describe('« Nos choix » page', () => {
  it('has a text for every choice, and no orphan text', () => {
    expect(choices.map((c) => c.key).sort()).toEqual(Object.keys(fr.choices).sort());
    expect(CHOICE_GROUPS.map((g) => g.key).sort()).toEqual(Object.keys(fr.groups).sort());
  });

  it('cites at least one study per choice, and uses every study', () => {
    for (const c of choices) expect(c.studies.length, c.key).toBeGreaterThan(0);
    expect([...new Set(choices.flatMap((c) => c.studies))].sort()).toEqual(Object.keys(STUDIES).sort());
  });

  it('keeps her private check-in off the partner’s side', () => {
    expect(choices.filter((c) => c.herOnly).map((c) => c.key)).toEqual(['checkin']);
  });
});
