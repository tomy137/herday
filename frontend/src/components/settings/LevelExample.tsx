// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { ExpertiseLevel } from '../../api/client';
import { capitalize, firstSentence } from '../../lib/text';

const PHASE = 'post_ovulatory';

/**
 * What the chosen explanation level changes, on a real extract of the home page
 * (same rules as pages/Home.tsx: name order, one sentence for « Je découvre »).
 */
export default function LevelExample({ level }: { level: ExpertiseLevel }) {
  const { t } = useTranslation('settings');
  const { t: tPhases } = useTranslation('phases');
  const everyday = tPhases(`${PHASE}.short`);
  const medical = tPhases('medical.luteal');
  const expert = level === 'expert';

  return (
    <div className="px-[18px] pb-4" aria-live="polite">
      <p className="text-[12.5px] leading-snug text-warm-500">{t(`display.level_hint.${level}`)}</p>
      <div className="mt-2 rounded-[14px] border border-warm-300 px-3.5 py-3">
        <div className="text-[11.5px] text-warm-500">{t('display.level_example')}</div>
        <div className="mt-1 text-[17px] font-bold leading-tight text-ink">{expert ? capitalize(medical) : everyday}</div>
        <div className="mt-0.5 text-[13px] italic text-ink-soft">{expert ? everyday : medical}</div>
        {level === 'decouverte' && (
          <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{firstSentence(tPhases(`${PHASE}.bio`))}</p>
        )}
      </div>
    </div>
  );
}
