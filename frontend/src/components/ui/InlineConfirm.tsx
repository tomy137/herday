// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';

interface Props {
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}

/** Inline « are you sure? » for destructive settings actions (cancel + red confirm). */
export default function InlineConfirm({ message, confirmLabel, onConfirm, onCancel, busy = false }: Props) {
  const { t } = useTranslation('common');
  return (
    <div className="px-[18px] py-4">
      <p className="mb-3 text-[13.5px] text-danger">{message}</p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] flex-1 rounded-[10px] bg-warm-200 text-[13px] font-medium text-ink-soft"
        >
          {t('actions.cancel')}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="min-h-[44px] flex-1 rounded-[10px] text-[13px] font-medium text-warm-50 disabled:opacity-50"
          style={{ background: 'var(--color-danger)' }}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
