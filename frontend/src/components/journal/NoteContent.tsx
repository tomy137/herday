// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { JournalEntry, SharedJournalEntry } from '../../api/client';
import { PASTILLE_GLYPHS } from '../../constants/phase-meta';
import type { PastilleId } from '../../constants/phase-meta';

/** What a note says, read-only: moments, what helped or not, free words. */
export default function NoteContent({ note }: { note: JournalEntry | SharedJournalEntry }) {
  const { t } = useTranslation('journal');
  const { t: tSpace } = useTranslation('space');
  // Only ever present in the author's own note.
  const mine = 'private_note' in note;
  const privateNote = mine ? note.private_note : null;
  const text = 'whitespace-pre-line break-words text-[13.5px] leading-snug';
  return (
    <div className="flex flex-col gap-1.5">
      {note.pastilles.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {note.pastilles.map((id) => (
            <span key={id} className="rounded-full border border-warm-300 px-2.5 py-1 text-[12.5px] text-ink">
              {PASTILLE_GLYPHS[id as PastilleId] ?? ''} {t(`pastilles.${id}`)}
            </span>
          ))}
        </div>
      )}
      {note.helpful && (
        <p className={`${text} text-ink`}><span style={{ color: 'var(--color-success)' }}>{t('note.helped_label')} :</span> {note.helpful}</p>
      )}
      {note.not_helpful && (
        <p className={`${text} text-ink`}><span style={{ color: 'var(--color-danger)' }}>{t('note.not_helped_label')} :</span> {note.not_helpful}</p>
      )}
      {note.free_text && (
        <p className={`${text} text-ink-soft`}><span className="text-warm-500">{mine ? t('note.free_label') : tSpace('journal.partner_free')} :</span> {note.free_text}</p>
      )}
      {privateNote && <p className={`${text} text-ink-soft`}>🔒 {privateNote}</p>}
    </div>
  );
}
