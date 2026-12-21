// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { EchoAggregate } from '../../api/client';
import EchoRow from './EchoRow';

interface EchoCardProps {
  echo: EchoAggregate;
  /** Heading of the partner's part: « Notes de Lou », « Ses notes »… */
  partnerTitle: string;
  onSeeAll: () => void;
  /** Folded to its heading until tapped. */
  folded?: boolean;
}

/** Home "Echo · previous cycle" recall card: my notes, else what my partner shared. */
export default function EchoCard({ echo, partnerTitle, onSeeAll, folded = false }: EchoCardProps) {
  const { t } = useTranslation('echoes');
  const mine = echo.helpful.length > 0 || echo.not_helpful.length > 0;
  const source = mine ? echo : echo.partner;
  const helpful = source?.helpful[0];
  const notHelpful = source?.not_helpful[0];
  if (!helpful && !notHelpful) return null;

  return (
    <details className="hd-card group" open={!folded}>
      <summary className="flex min-h-[28px] cursor-pointer list-none items-center justify-between [&::-webkit-details-marker]:hidden">
        <span className="hd-caps text-warm-500">{t('card.eyebrow')}</span>
        <span aria-hidden="true" className="text-warm-500 transition-transform group-open:rotate-90">›</span>
      </summary>

      <h3 className="mb-3.5 mt-3 text-[16px] font-normal leading-snug text-ink" style={{ textWrap: 'pretty' }}>
        {mine ? t('card.title') : t('card.title_partner', { title: partnerTitle })}
      </h3>

      <div className="flex flex-col gap-2.5">
        {helpful && <EchoRow tone="helpful" label={t('helped')} item={helpful} />}
        {notHelpful && <EchoRow tone="avoid" label={t('not_helped')} item={notHelpful} />}
      </div>

      <button
        type="button"
        onClick={onSeeAll}
        className="mt-2.5 text-[12px] text-warm-500 transition-colors hover:text-ink"
      >
        {t('card.see_all')} →
      </button>
    </details>
  );
}
