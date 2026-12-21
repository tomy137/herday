// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { JournalEntry, SharedJournalEntry } from '../../api/client';
import { parseDate } from '../../lib/date-utils';
import { PASTILLE_GLYPHS } from '../../constants/phase-meta';
import type { PastilleId } from '../../constants/phase-meta';

interface Props {
  notes: (JournalEntry | SharedJournalEntry)[];
  /** My own notes: they open to be corrected. */
  editable?: boolean;
  /** Show the whole note instead of one line. */
  full?: boolean;
}

/** Notes, one row each; a tap opens the day. */
export default function NoteList({ notes, editable = false, full = false }: Props) {
  const { t, i18n } = useTranslation('echoes');
  const { t: tJournal } = useTranslation('journal');
  const navigate = useNavigate();

  const dayLabel = (iso: string) => {
    const date = parseDate(iso);
    const year = date.getFullYear() === new Date().getFullYear() ? undefined : ('numeric' as const);
    return new Intl.DateTimeFormat(i18n.language, { weekday: 'long', day: 'numeric', month: 'long', year })
      .format(date)
      .replace(/^\w/, (c) => c.toUpperCase());
  };
  const summary = (n: JournalEntry | SharedJournalEntry) =>
    [
      ...n.pastilles.map((p) => `${PASTILLE_GLYPHS[p as PastilleId] ?? '·'} ${tJournal(`pastilles.${p}`)}`),
      n.helpful ? `${t('helped').toLowerCase()} : ${n.helpful}` : null,
      n.not_helpful ? `${t('not_helped').toLowerCase()} : ${n.not_helpful}` : null,
      n.free_text ? `« ${n.free_text} »` : null,
      // Only in the author's own list.
      'private_note' in n && n.private_note ? `🔒 ${n.private_note}` : null,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <div className="overflow-hidden rounded-[20px] bg-warm-100">
      {notes.map((n, i) => (
        <button
          key={n.entry_date}
          type="button"
          onClick={() => navigate(`/journal?date=${n.entry_date}`, { state: { from: 'carnet' } })}
          className={`flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left ${i > 0 ? 'border-t border-warm-300' : ''}`}
        >
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[12px] text-warm-500">{dayLabel(n.entry_date)}</span>
            <span className={`text-[14px] text-ink ${full ? 'whitespace-pre-line break-words leading-relaxed' : 'truncate'}`}>
              {summary(n) || t('carnet.empty_note')}
            </span>
          </span>
          {editable && <span className="text-[12px] text-ink-soft">{t('carnet.edit')}</span>}
        </button>
      ))}
    </div>
  );
}
