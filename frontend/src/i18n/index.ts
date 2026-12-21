import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

// FR
import frCommon from './locales/fr/common.json';
import frCalendar from './locales/fr/calendar.json';
import frEvents from './locales/fr/events.json';
import frAuth from './locales/fr/auth.json';
import frSettings from './locales/fr/settings.json';
import frInfo from './locales/fr/info.json';
import frPhases from './locales/fr/phases.json';
import frJournal from './locales/fr/journal.json';
import frEchoes from './locales/fr/echoes.json';
import frOnboarding from './locales/fr/onboarding.json';
import frWelcome from './locales/fr/welcome.json';
import frSpace from './locales/fr/space.json';
import frEvidence from './locales/fr/evidence.json';

// EN
import enCommon from './locales/en/common.json';
import enCalendar from './locales/en/calendar.json';
import enEvents from './locales/en/events.json';
import enAuth from './locales/en/auth.json';
import enSettings from './locales/en/settings.json';
import enInfo from './locales/en/info.json';
import enPhases from './locales/en/phases.json';
import enJournal from './locales/en/journal.json';
import enEchoes from './locales/en/echoes.json';
import enOnboarding from './locales/en/onboarding.json';
import enWelcome from './locales/en/welcome.json';
import enSpace from './locales/en/space.json';
import enEvidence from './locales/en/evidence.json';

// DE
import deCommon from './locales/de/common.json';
import deCalendar from './locales/de/calendar.json';
import deEvents from './locales/de/events.json';
import deAuth from './locales/de/auth.json';
import deSettings from './locales/de/settings.json';
import deInfo from './locales/de/info.json';
import dePhases from './locales/de/phases.json';
import deJournal from './locales/de/journal.json';
import deEchoes from './locales/de/echoes.json';
import deOnboarding from './locales/de/onboarding.json';
import deWelcome from './locales/de/welcome.json';
import deSpace from './locales/de/space.json';
import deEvidence from './locales/de/evidence.json';

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      fr: {
        common: frCommon,
        calendar: frCalendar,
        events: frEvents,
        auth: frAuth,
        settings: frSettings,
        info: frInfo,
        phases: frPhases,
        journal: frJournal,
        echoes: frEchoes,
        onboarding: frOnboarding,
        welcome: frWelcome,
        space: frSpace,
        evidence: frEvidence,
      },
      en: {
        common: enCommon,
        calendar: enCalendar,
        events: enEvents,
        auth: enAuth,
        settings: enSettings,
        info: enInfo,
        phases: enPhases,
        journal: enJournal,
        echoes: enEchoes,
        onboarding: enOnboarding,
        welcome: enWelcome,
        space: enSpace,
        evidence: enEvidence,
      },
      de: {
        common: deCommon,
        calendar: deCalendar,
        events: deEvents,
        auth: deAuth,
        settings: deSettings,
        info: deInfo,
        phases: dePhases,
        journal: deJournal,
        echoes: deEchoes,
        onboarding: deOnboarding,
        welcome: deWelcome,
        space: deSpace,
        evidence: deEvidence,
      },
    },
    fallbackLng: 'fr',
    ns: ['common', 'dashboard', 'calendar', 'events', 'tips', 'auth', 'settings', 'info', 'phases', 'journal', 'echoes', 'onboarding', 'welcome', 'space'],
    defaultNS: 'common',
    detection: {
      order: ['querystring', 'localStorage', 'navigator'],
      caches: ['localStorage'],
    },
    interpolation: {
      escapeValue: false,
    },
  });

export default i18n;
