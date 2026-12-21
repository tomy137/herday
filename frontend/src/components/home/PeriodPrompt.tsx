// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';
import { ZONE_HEX, ZONE_INK_HEX } from '../../constants/phases';

interface Props {
  icon: ReactNode;
  title: string;
  body: string;
  yes: string;
  other: string;
  disabled: boolean;
  onYes: () => void;
  onOther: () => void;
}

/** Spotlighted question about the period (« commencé ? », « terminées ? »): today, or another day. */
export default function PeriodPrompt({ icon, title, body, yes, other, disabled, onYes, onOther }: Props) {
  return (
    <div className="flex flex-col gap-2.5 rounded-[20px] border-2 px-4 py-4" style={{ borderColor: ZONE_HEX.nuit }}>
      <div className="flex items-center gap-2.5">
        {icon}
        <div className="text-[16px] font-bold text-ink">{title}</div>
      </div>
      <p className="text-[13px] leading-snug text-ink-soft">{body}</p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onYes}
          disabled={disabled}
          className="min-h-[44px] rounded-[12px] text-[14px] font-bold disabled:opacity-50"
          style={{ background: ZONE_INK_HEX.nuit, color: 'var(--color-on-accent)' }}
        >
          {yes}
        </button>
        <button type="button" onClick={onOther} className="min-h-[44px] rounded-[12px] border border-warm-300 text-[14px] text-ink">
          {other}
        </button>
      </div>
    </div>
  );
}
