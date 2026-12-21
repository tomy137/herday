// SPDX-License-Identifier: AGPL-3.0-or-later
/** Helplines shown after a worrying check-in answer, by app language. */
export interface HelpResource {
  name: string;
  detail: string;
  href: string;
  action: string;
}

export const HELP_RESOURCES: Record<'fr' | 'en' | 'de', HelpResource[]> = {
  fr: [
    { name: '3919 · Violences Femmes Info', detail: 'Écoute gratuite et anonyme, 24 h/24, 7 j/7. N’apparaît pas sur les factures de téléphone.', href: 'tel:3919', action: 'Appeler le 3919' },
    { name: '17 · Police secours', detail: 'En cas de danger immédiat (ou le 112 depuis n’importe quel pays d’Europe).', href: 'tel:17', action: 'Appeler le 17' },
    { name: 'SMS au 114', detail: 'Si tu ne peux pas parler : un SMS au 114 permet de joindre les secours.', href: 'sms:114', action: 'Écrire au 114' },
    { name: 'arretonslesviolences.gouv.fr', detail: 'Tchat anonyme avec des policiers et gendarmes formés, 24 h/24, pour signaler ou demander conseil.', href: 'https://arretonslesviolences.gouv.fr', action: 'Ouvrir le site' },
  ],
  en: [
    { name: '112 / 999 · Emergency', detail: 'If you are in immediate danger.', href: 'tel:112', action: 'Call 112' },
    { name: 'National Domestic Abuse Helpline (UK)', detail: '0808 2000 247 — free and confidential, 24/7.', href: 'tel:08082000247', action: 'Call the helpline' },
    { name: 'National Domestic Violence Hotline (US)', detail: '1-800-799-7233 — or text START to 88788.', href: 'tel:18007997233', action: 'Call the hotline' },
    { name: 'France: 3919', detail: 'Free and anonymous listening line, 24/7 (French).', href: 'tel:3919', action: 'Call 3919' },
  ],
  de: [
    { name: '110 · Polizei', detail: 'Bei akuter Gefahr (oder 112 aus jedem Land in Europa).', href: 'tel:110', action: '110 anrufen' },
    { name: 'Hilfetelefon „Gewalt gegen Frauen“ · 116 016', detail: 'Kostenlos, anonym, rund um die Uhr, in vielen Sprachen (Deutschland).', href: 'tel:116016', action: '116 016 anrufen' },
    { name: 'Frauenhelpline · 0800 222 555', detail: 'Kostenlos und anonym, rund um die Uhr (Österreich).', href: 'tel:0800222555', action: 'Helpline anrufen' },
  ],
};

export const VIOLENTOMETRE_URL = 'https://www.paris.fr/pages/le-violentometre-un-outil-simple-pour-reperer-les-violences-dans-le-couple-32819';
