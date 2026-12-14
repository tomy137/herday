// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * fr / en / de must offer the same keys and the same {{variables}}: a missing
 * key shows its raw path in the app, a missing variable drops a name.
 */
import { describe, expect, it } from 'vitest';

const files = import.meta.glob('./locales/*/*.json', { eager: true, import: 'default' }) as Record<
  string,
  unknown
>;

const LANGS = ['fr', 'en', 'de'] as const;
// Plural suffixes differ per language (fr has _many): compare the base key.
const PLURAL = /_(zero|one|two|few|many|other)$/;
// Pronoun contexts only exist where grammar needs them (en « they need »).
const CONTEXT = /_iel$/;

function flatten(obj: unknown, prefix = '', out = new Map<string, string>()) {
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => flatten(v, `${prefix}[${i}]`, out));
  } else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  } else {
    out.set(prefix.replace(PLURAL, ''), String(obj));
  }
  return out;
}

const vars = (s: string) => [...s.matchAll(/\{\{\s*(\w+)/g)].map((m) => m[1]).sort();

const namespaces = [...new Set(Object.keys(files).map((p) => p.split('/').pop()!))].sort();

describe.each(namespaces)('%s', (ns) => {
  const byLang = Object.fromEntries(
    LANGS.map((l) => [l, flatten(files[`./locales/${l}/${ns}`])]),
  ) as Record<(typeof LANGS)[number], Map<string, string>>;

  it('exists in every language', () => {
    for (const l of LANGS) expect(files[`./locales/${l}/${ns}`], `${l}/${ns}`).toBeDefined();
  });

  it.each(['en', 'de'] as const)('%s has the same keys as fr', (l) => {
    const fr = [...byLang.fr.keys()];
    const other = [...byLang[l].keys()];
    expect(other.filter((k) => !byLang.fr.has(k) && !CONTEXT.test(k)), `extra in ${l}`).toEqual([]);
    expect(fr.filter((k) => !byLang[l].has(k)), `missing in ${l}`).toEqual([]);
  });

  it.each(['en', 'de'] as const)('%s uses the same {{variables}} as fr', (l) => {
    const diffs: string[] = [];
    for (const [k, v] of byLang.fr) {
      const o = byLang[l].get(k);
      if (o !== undefined && vars(v).join() !== vars(o).join()) diffs.push(`${k}: fr[${vars(v)}] ${l}[${vars(o)}]`);
    }
    expect(diffs).toEqual([]);
  });
});
