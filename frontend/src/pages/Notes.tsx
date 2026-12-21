// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import type { JournalEntry, SharedJournalEntry } from '../api/client';
import { usePartner } from '../lib/partner';
import Header from '../components/layout/Header';
import NoteList from '../components/echoes/NoteList';

const PAGE = 50;

/** Every note: mine (`/notes/mine`) or what the partner shared (`/notes/partner`). */
export default function Notes() {
  const mine = useParams().who !== 'partner';
  const { t } = useTranslation('echoes');
  const { t: tCommon } = useTranslation('common');
  const { t: tSpace } = useTranslation('space');
  const partnerNotes = usePartner().about(tSpace, 'journal.partner_notes');
  const [notes, setNotes] = useState<(JournalEntry | SharedJournalEntry)[] | null>(null);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(async (offset: number) => {
    setBusy(true);
    setError(false);
    try {
      const page = await (mine ? api.journal.list(offset, PAGE) : api.journal.shared(offset, PAGE));
      setNotes((prev) => (offset === 0 ? page.items : [...(prev ?? []), ...page.items]));
      setTotal(page.total);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }, [mine]);
  useEffect(() => { void load(0); }, [load]);

  return (
    <div>
      <Header rightLabel={tCommon('nav.carnet').toUpperCase()} />
      <div className="flex flex-col gap-4 px-5 pb-6 pt-2">
        <div>
          <Link to="/echoes" className="inline-flex min-h-[36px] items-center text-[13px] text-ink-soft underline-offset-2 hover:underline">
            ← {t('carnet.title')}
          </Link>
          <h1 className="text-[30px] font-bold leading-tight tracking-tight text-ink">{mine ? t('carnet.all_mine') : partnerNotes}</h1>
          {total > 0 && <p className="mt-1 text-[13.5px] text-warm-500">{t('carnet.count', { count: total })}</p>}
        </div>
        {!notes && !error && <div className="loading-shimmer h-72 rounded-[20px]" />}
        {notes && notes.length > 0 && <NoteList notes={notes} editable={mine} full />}
        {notes?.length === 0 && <p className="text-[13.5px] text-warm-500">{t('carnet.none')}</p>}
        {error && <p role="alert" className="font-medium text-danger">{tCommon('error')}</p>}
        {notes && notes.length < total && (
          <button
            type="button"
            disabled={busy}
            onClick={() => load(notes.length)}
            className="min-h-[48px] rounded-[14px] border border-warm-300 text-[14px] font-medium text-ink disabled:opacity-50"
          >
            {t('carnet.more')}
          </button>
        )}
      </div>
    </div>
  );
}
