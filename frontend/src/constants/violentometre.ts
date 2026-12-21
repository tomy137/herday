// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The 23 situations of the violentomètre, in its order (texts: space.json,
 * `wellbeing.items`). Adapted from the edition by the Ville de Paris, the
 * Département de la Seine-Saint-Denis and En avant toute(s):
 * https://cdn.paris.fr/paris/2020/03/12/88c9fe22f8a5c215b2730590a9289631.pdf
 */
export const VIOLENTOMETRE_ITEMS = 23;
export type ViolentometreZone = 'green' | 'orange' | 'red';

export function zoneOfItem(item: number): ViolentometreZone {
  if (item <= 5) return 'green';
  return item <= 15 ? 'orange' : 'red';
}

/** « Non » to a healthy sign is worth a word; « oui » follows the zone of the situation. */
export function concernOf(item: number, yes: boolean): 'none' | 'talk' | 'help' {
  const zone = zoneOfItem(item);
  if (zone === 'green') return yes ? 'none' : 'talk';
  if (!yes) return 'none';
  return zone === 'red' ? 'help' : 'talk';
}
