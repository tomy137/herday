// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * How the app refers to the partner: the optional nickname, else the chosen
 * pronoun (elle / il / iel). Feed `who` + `context` to i18n strings that start
 * with the partner, e.g. t('labels.she_needs_you_to_be', partnerVars).
 */
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useAuth } from '../contexts/AuthContext';
import type { Pronouns } from '../api/client';

export interface PartnerVars {
  /** Capitalised subject: « Lou », « Elle », « Iel »… */
  who: string;
  /** i18n context (pronoun) — only when no nickname, so grammar follows the pronoun. */
  context?: Pronouns;
}

export function usePartner(): {
  /** Interpolation options for i18n: t(key, partner.vars). */
  vars: PartnerVars & Record<string, string | undefined>;
  nickname: string | null;
  pronouns: Pronouns;
  /**
   * A sentence about the partner, from keys `key` (elle), `key_il`, `key_iel`
   * and `key_name` (with {{name}}, used when a nickname is set).
   */
  phrase: (tf: TFunction, key: string) => string;
  /** Same, but for her and without a nickname: the neutral `key_her` (« ton ou ta partenaire »). */
  about: (tf: TFunction, key: string) => string;
} {
  const { t } = useTranslation('common');
  const { user } = useAuth();
  const pronouns: Pronouns = user?.partner_pronouns ?? 'elle';
  const nickname = user?.partner_nickname?.trim() || null;
  const phrase = (tf: TFunction, key: string) =>
    nickname
      ? tf(`${key}_name`, { name: nickname })
      : tf(key, { context: pronouns === 'elle' ? undefined : pronouns });
  return {
    vars: { who: nickname ?? t(`partner.pronoun.${pronouns}`), context: nickname ? undefined : pronouns },
    nickname,
    pronouns,
    phrase,
    about: (tf, key) =>
      user?.role === 'menstruating' && !nickname ? tf(`${key}_her`) : phrase(tf, key),
  };
}
