// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Contraception } from '../api/client';

export const CONTRACEPTION_OPTIONS: Contraception[] = [
  'non', 'pilule_combinee', 'pilule_progestative', 'sterilet_hormonal', 'implant', 'inconnu',
];

/** Hormonal methods: neither the phases nor ovulation can be read off a calendar.
 *  Mirrors HORMONAL_CONTRACEPTION in backend/app/schemas/user.py. */
const HORMONAL: Contraception[] = ['oui', 'pilule_combinee', 'pilule_progestative', 'sterilet_hormonal', 'implant'];

export const isHormonal = (c: Contraception | null | undefined): boolean => !!c && HORMONAL.includes(c);
