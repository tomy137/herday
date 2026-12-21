// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { Contraception } from '../../api/client';
import { CONTRACEPTION_OPTIONS, canForecastPeriod, isHormonal } from '../../lib/contraception';

/** Which contraception: the method changes what the app can say. */
export default function ContraceptionChoice({ label, value, isHer, onChange }: {
  label: string;
  value: Contraception | null;
  isHer: boolean;
  onChange: (c: Contraception) => void;
}) {
  const { t } = useTranslation('settings');
  return (
    <div>
      <div role="radiogroup" aria-label={label} className="flex flex-col gap-1.5">
        {CONTRACEPTION_OPTIONS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value === c}
            onClick={() => onChange(c)}
            className={`min-h-[44px] rounded-[10px] px-3.5 text-left text-[14px] leading-tight transition-colors ${
              value === c ? 'bg-ink font-bold text-warm-50' : 'bg-warm-200 text-ink-soft hover:bg-warm-300'
            }`}
          >
            {t(`her_data.contraception_options.${c}`)}
          </button>
        ))}
      </div>
      {isHormonal(value) && (
        <p className="mt-2 text-[12.5px] leading-snug text-ink-soft">
          {t('her_data.contraception_hormonal')}{' '}
          {t(canForecastPeriod(value) ? 'her_data.contraception_forecast' : 'her_data.contraception_no_forecast')}
        </p>
      )}
      <p className="mt-2 text-[12px] leading-snug text-warm-500">
        {t(isHer ? 'her_data.contraception_private_her' : 'her_data.contraception_private')}
      </p>
    </div>
  );
}
