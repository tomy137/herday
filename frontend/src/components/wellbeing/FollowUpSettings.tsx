// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import type { WellbeingAnswer } from '../../api/client';
import { useToast } from '../ui/Toast';
import SettingsGroup from '../settings/SettingsGroup';
import SettingsRow from '../settings/SettingsRow';
import InlineConfirm from '../ui/InlineConfirm';
import { parseUtc } from '../../lib/space';

/** « Mon suivi »: her check-in history and rhythm. Her settings only. */
export default function FollowUpSettings() {
  const { t, i18n } = useTranslation('space');
  const { t: tCommon } = useTranslation('common');
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [history, setHistory] = useState<WellbeingAnswer[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [confirmErase, setConfirmErase] = useState(false);

  useEffect(() => {
    api.wellbeing.prefs().then((p) => setEnabled(p.enabled)).catch(() => {});
    api.wellbeing.history().then(setHistory).catch(() => {});
  }, []);

  if (enabled === null) return null;

  const toggle = async () => {
    try {
      const p = await api.wellbeing.setPrefs(!enabled);
      setEnabled(p.enabled);
    } catch {
      showToast(tCommon('error'), 'error');
    }
  };

  const erase = async () => {
    try {
      await api.wellbeing.erase();
      setHistory([]);
      setConfirmErase(false);
      showToast(t('followup.erased'));
    } catch {
      showToast(tCommon('error'), 'error');
    }
  };

  const fmt = (iso: string) =>
    parseUtc(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <SettingsGroup title={t('followup.group')}>
      <p className="px-[18px] py-3.5 text-[13px] leading-relaxed text-ink-soft">{t('followup.hint')}</p>
      <SettingsRow label={t('followup.toggle')} value={enabled ? t('followup.on') : t('followup.off')} onClick={toggle} />
      <SettingsRow label={t('followup.history')} value={String(history.length)} onClick={() => setShowHistory((v) => !v)} expanded={showHistory} />
      {showHistory && (
        <div className="px-[18px] pb-3">
          {history.length === 0 ? (
            <p className="text-[13px] text-warm-500">{t('followup.empty')}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {history.map((h) => (
                <li key={h.date} className="text-[13.5px] leading-snug text-ink">
                  <div className="text-[12px] text-warm-500">{fmt(h.date)}</div>
                  {h.item !== null && h.yes !== null ? (
                    <div className="flex justify-between gap-3">
                      <span>{t(`wellbeing.items.${h.item}`)}</span>
                      <span className="flex-none font-bold">{t(h.yes ? 'wellbeing.yes' : 'wellbeing.no')}</span>
                    </div>
                  ) : (
                    <span>{h.level ? t(`followup.level_${h.level}`) : '—'}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <SettingsRow label={t('followup.help')} onClick={() => navigate('/aide')} />
      {history.length > 0 && (confirmErase ? (
        <InlineConfirm
          message={t('followup.erase_confirm')}
          confirmLabel={t('followup.erase_final')}
          onConfirm={erase}
          onCancel={() => setConfirmErase(false)}
        />
      ) : (
        <SettingsRow label={t('followup.erase')} tone="warn" onClick={() => setConfirmErase(true)} />
      ))}
    </SettingsGroup>
  );
}
