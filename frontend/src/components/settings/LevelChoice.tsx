// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { ExpertiseLevel } from '../../api/client';

const LEVELS: ExpertiseLevel[] = ['decouverte', 'bases', 'expert'];

/** Which words the app uses; each option says what it changes. */
export default function LevelChoice({ value, onChange }: { value: ExpertiseLevel | null; onChange: (l: ExpertiseLevel) => void }) {
  const { t } = useTranslation('settings');
  const { t: tOnb } = useTranslation('onboarding');
  return (
    <div className="px-[18px] py-4">
      <div className="mb-2 text-[15px] text-ink">{t('display.level')}</div>
      <div role="radiogroup" aria-label={t('display.level')} className="flex flex-col gap-1.5">
        {LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={value === l}
            onClick={() => onChange(l)}
            className={`flex min-h-[52px] flex-col justify-center rounded-[10px] px-3.5 py-2 text-left transition-colors ${
              value === l ? 'bg-ink text-warm-50' : 'bg-warm-200 text-ink-soft hover:bg-warm-300'
            }`}
          >
            <span className="text-[14px] font-bold leading-tight">{tOnb(`step_partner.level.${l}.title`)}</span>
            <span className="text-[12.5px] leading-snug">{tOnb(`step_partner.level.${l}.body`)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
