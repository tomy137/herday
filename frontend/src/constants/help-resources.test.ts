// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { HELP_RESOURCES } from './help-resources';

describe('HELP_RESOURCES', () => {
  it.each(['fr', 'en', 'de'] as const)('%s has an emergency number and a helpline', (lang) => {
    const list = HELP_RESOURCES[lang];
    expect(list.length).toBeGreaterThanOrEqual(2);
    expect(list.some((r) => /^tel:(17|112|110|999)$/.test(r.href))).toBe(true);
  });

  it('only links to phone, SMS or https', () => {
    for (const r of Object.values(HELP_RESOURCES).flat()) {
      expect(r.href).toMatch(/^(tel:\d+|sms:\d+|https:\/\/)/);
      expect(r.name && r.detail && r.action).toBeTruthy();
    }
  });

  it('France keeps 3919, 17 and SMS 114', () => {
    const hrefs = HELP_RESOURCES.fr.map((r) => r.href);
    expect(hrefs).toEqual(expect.arrayContaining(['tel:3919', 'tel:17', 'sms:114']));
  });
});
