// SPDX-License-Identifier: AGPL-3.0-or-later
/** Studies behind the app's choices (page « Nos choix »). Texts: i18n `evidence`. */

/** How much of the article we read. */
type Read = 'full' | 'partial' | 'abstract';

interface Study {
  label: string;
  href: string;
  read: Read;
  /** Key in evidence.funding: a link between the authors and an interested company. */
  funding?: 'clearblue' | 'oura' | 'natural_cycles' | 'apple' | 'organon' | 'industry';
}

const doi = (label: string, id: string, read: Read, funding?: Study['funding']): Study =>
  ({ label, href: `https://doi.org/${id}`, read, funding });

export const STUDIES = {
  johnson: doi('Johnson 2018', '10.1080/03007995.2018.1475348', 'full', 'clearblue'),
  shimoda: doi('Shimoda 2017', '10.1093/beheco/arx124', 'full'),
  thigpen: doi('Thigpen 2025', '10.2196/60667', 'full', 'oura'),
  wilcox: doi('Wilcox 2000', '10.1136/bmj.321.7271.1259', 'full'),
  fehring: doi('Fehring 2006', '10.1111/j.1552-6909.2006.00051.x', 'full'),
  bull: doi('Bull 2019', '10.1038/s41746-019-0152-7', 'full', 'natural_cycles'),
  najmabadi: doi('Najmabadi 2020', '10.1111/ppe.12644', 'full'),
  lenton: doi('Lenton 1984', '10.1111/j.1471-0528.1984.tb04831.x', 'abstract'),
  henry: doi('Henry 2024', '10.1093/humrep/deae215', 'full'),
  li: doi('Li 2023', '10.1038/s41746-023-00848-1', 'full', 'apple'),
  urrutia: doi('Peragallo Urrutia 2018', '10.1097/aog.0000000000002784', 'abstract'),
  milsom: doi('Milsom & Korver 2008', '10.1783/147118908786000451', 'full', 'organon'),
  apter: doi('Apter 2014', '10.1016/j.fertnstert.2014.03.004', 'abstract'),
  romans: doi('Romans 2012', '10.1016/j.genm.2012.07.003', 'full'),
  reilly: doi('Reilly 2024', '10.1016/j.jad.2024.01.066', 'full'),
  pletzer: doi('Pletzer 2026', '10.1038/s44294-026-00140-z', 'partial'),
  jang: doi('Jang 2025', '10.1371/journal.pone.0318576', 'full'),
  mcnulty: doi('McNulty 2020', '10.1007/s40279-020-01319-3', 'full'),
  arslan: doi('Arslan 2021', '10.1037/pspp0000208', 'full'),
  jones_desire: doi('Jones 2018', '10.1016/j.psyneuen.2017.12.015', 'full'),
  schleifenbaum: doi('Schleifenbaum 2022', '10.1016/j.yhbeh.2022.105202', 'full'),
  armour_pain: doi('Armour 2019 (a)', '10.1089/jwh.2018.7615', 'abstract'),
  marjoribanks: doi('Marjoribanks 2015', '10.1002/14651858.cd001751.pub3', 'partial', 'industry'),
  jo: doi('Jo 2018', '10.1038/s41598-018-34303-z', 'full'),
  armour_exercise: doi('Armour 2019 (b)', '10.1002/14651858.cd004142.pub4', 'full'),
  decorte: doi('De Corte 2024', '10.1111/1471-0528.17973', 'full'),
  spalding: doi('Spalding 1993', '10.2117/psysoc.1993.92', 'abstract'),
  mooney: doi('Mooney-Somers 2008', '10.1080/03630240802134134', 'abstract'),
  ussher: doi('Ussher 2017', '10.1371/journal.pone.0175068', 'full'),
  martijn: { label: 'Martijn 2026', href: 'https://ceur-ws.org/Vol-4266/paper10.pdf', read: 'partial' },
  rogers: doi('Rogers 2022', '10.1177/15248380221090218', 'full'),
  afrouz: doi('Afrouz 2023', '10.1177/15248380211046752', 'abstract'),
  gomes: doi('Gomes 2026', '10.1590/1413-81232026312.06912024', 'full'),
  feltner: doi('Feltner 2025', '10.1001/jama.2025.2449', 'full'),
  scutt: doi('Scutt 1996', '10.1093/oxfordjournals.humrep.a019142', 'full'),
  kaufman: doi('Kaufman 2025', '10.2196/65448', 'abstract'),
  notbohm: doi('Notbohm 2023', '10.1111/apha.14013', 'partial'),
  gillings: doi('Gillings 2014', '10.1111/eva.12190', 'full'),
} satisfies Record<string, Study>;

export type StudyId = keyof typeof STUDIES;
export type Level = 'solid' | 'probable' | 'choice';

export interface AppChoice {
  key: string;
  level: Level;
  studies: StudyId[];
  /** The text details what the app does in a list. */
  points?: boolean;
  /** About her private check-in: never shown on the partner's side. */
  herOnly?: boolean;
}

export const CHOICE_GROUPS: { key: string; choices: AppChoice[] }[] = [
  {
    key: 'compute',
    choices: [
      { key: 'ranges', level: 'choice', studies: ['johnson', 'shimoda', 'thigpen', 'wilcox'], points: true },
      { key: 'own_cycles', level: 'solid', studies: ['najmabadi', 'bull', 'li'] },
      { key: 'moments', level: 'choice', studies: ['romans', 'jang'] },
      { key: 'landmark', level: 'probable', studies: ['lenton', 'bull', 'najmabadi', 'henry'] },
      { key: 'period_length', level: 'solid', studies: ['fehring', 'najmabadi'] },
      { key: 'contraception', level: 'probable', studies: ['milsom', 'apter', 'arslan'], points: true },
      { key: 'not_birth_control', level: 'solid', studies: ['urrutia', 'wilcox'] },
    ],
  },
  {
    key: 'say',
    choices: [
      { key: 'mood', level: 'probable', studies: ['romans', 'reilly', 'pletzer'] },
      { key: 'thinking', level: 'solid', studies: ['jang', 'mcnulty'] },
      { key: 'pain', level: 'solid', studies: ['armour_pain', 'marjoribanks', 'jo', 'armour_exercise', 'decorte'] },
      { key: 'desire', level: 'probable', studies: ['arslan', 'jones_desire', 'schleifenbaum'] },
      { key: 'removed', level: 'choice', studies: ['scutt', 'kaufman', 'notbohm', 'gillings', 'jang'], points: true },
    ],
  },
  {
    key: 'share',
    choices: [
      { key: 'partner', level: 'choice', studies: ['spalding', 'mooney', 'ussher'] },
      { key: 'consent', level: 'choice', studies: ['martijn', 'rogers', 'afrouz'] },
      { key: 'checkin', level: 'choice', studies: ['gomes', 'feltner'], herOnly: true },
    ],
  },
];
