// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import type { EchoAggregate, JournalEntry, SharedJournalEntry } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { usePartner } from '../lib/partner';
import type { Phase } from '../lib/cycle-engine';
import { PHASE_HEX } from '../constants/phases';
import { PHASE_ORDER, PASTILLE_GLYPHS } from '../constants/phase-meta';
import type { PastilleId } from '../constants/phase-meta';
import { isHormonal } from '../lib/contraception';
import Header from '../components/layout/Header';
import EchoRow from '../components/home/EchoRow';
import FrequencyRow from '../components/echoes/FrequencyRow';
import NoteList from '../components/echoes/NoteList';

const RECENT_NOTES = 5;

interface Page<T> {
  items: T[];
  total: number;
}

const filled = (echo: EchoAggregate | null | undefined): boolean =>
  !!echo && (echo.frequent.length > 0 || echo.helpful.length > 0 || echo.not_helpful.length > 0 || echo.history.length > 0);

const monthLabel = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })
    .format(new Date(iso))
    .replace(/^\w/, (c) => c.toUpperCase());

/** One author's echoes: frequent moments, what helped, note excerpts. */
function EchoBlocks({ echo, notesTitle }: { echo: EchoAggregate; notesTitle: string }) {
  const { t } = useTranslation('echoes');
  const { t: tJournal } = useTranslation('journal');
  return (
    <>
      {echo.frequent.length > 0 && (
        <div className="hd-card">
          <div className="hd-caps mb-3 text-warm-500">{t('frequent_title')}</div>
          <div className="flex flex-col gap-2">
            {echo.frequent.map((f) => (
              <FrequencyRow
                key={f.pastille}
                glyph={PASTILLE_GLYPHS[f.pastille as PastilleId] ?? '·'}
                label={tJournal(`pastilles.${f.pastille}`)}
                count={f.count}
                total={f.total}
              />
            ))}
          </div>
        </div>
      )}

      {(echo.helpful.length > 0 || echo.not_helpful.length > 0) && (
        <div className="hd-card">
          <div className="hd-caps mb-3 text-warm-500">{t('loop_title')}</div>
          <div className="flex flex-col gap-2.5">
            {echo.helpful.map((h, i) => (
              <EchoRow key={`h${i}`} tone="helpful" label={t('helped')} item={h} />
            ))}
            {echo.not_helpful.map((h, i) => (
              <EchoRow key={`n${i}`} tone="avoid" label={t('not_helped')} item={h} />
            ))}
          </div>
        </div>
      )}

      {echo.history.length > 0 && (
        <div className="hd-card">
          <div className="hd-caps mb-3 text-warm-500">{notesTitle}</div>
          {echo.history.map((h, i) => (
            <div
              key={i}
              className={`pb-3 ${i === 0 ? '' : 'pt-3'} ${
                i < echo.history.length - 1 ? 'border-b-[0.5px] border-warm-300' : ''
              }`}
            >
              <div className="hd-meta mb-1 text-warm-400">
                {monthLabel(h.cycle_start)} · J{h.day_from}–J{h.day_to}
              </div>
              {h.note && <p className="text-[13.5px] leading-relaxed text-ink-soft">« {h.note} »</p>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export default function Echoes() {
  const { t } = useTranslation('echoes');
  const { t: tPhases } = useTranslation('phases');
  const { t: tCommon } = useTranslation('common');

  const [searchParams] = useSearchParams();
  const [selected, setSelected] = useState<Phase | null>(null);
  const [echo, setEcho] = useState<EchoAggregate | null>(null);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState<Page<JournalEntry> | null>(null);
  const [partnerList, setPartnerList] = useState<Page<SharedJournalEntry> | null>(null);
  const requestId = useRef(0);
  const { t: tSpace } = useTranslation('space');
  const { user } = useAuth();
  const isHer = user?.role === 'menstruating';
  // Echoes are sorted by phase: without phases, only the notes remain.
  const phasesHidden = isHormonal(user?.contraception);
  const partnerNotes = usePartner().about(tSpace, 'journal.partner_notes');

  useEffect(() => {
    api.journal.list(0, RECENT_NOTES)
      .then(setNotes)
      .catch(() => setNotes({ items: [], total: 0 }));
    api.journal.shared(0, RECENT_NOTES)
      .then(setPartnerList)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (phasesHidden) return;
    (async () => {
      const request = ++requestId.current;
      try {
        const param = searchParams.get('phase');
        const initial =
          param && (PHASE_ORDER as readonly string[]).includes(param) ? (param as Phase) : null;
        const phase = initial ?? ((await api.phases.today()).phase as Phase);
        const next = initial ? await api.echoes.forPhase(initial) : await api.echoes.current();
        if (request !== requestId.current) return; // the user already picked another phase
        setSelected(phase);
        setEcho(next);
      } catch {
        // ignore
      } finally {
        if (request === requestId.current) setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Switch phase: drop the previous phase's content right away, then load the
   *  new one. A slow answer never lands on a phase the user already left. */
  const selectPhase = async (phase: Phase) => {
    const request = ++requestId.current;
    setSelected(phase);
    setEcho(null);
    setLoading(true);
    try {
      const next = await api.echoes.forPhase(phase);
      if (request === requestId.current) setEcho(next);
    } catch {
      if (request === requestId.current) setEcho(null);
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  };

  const hasContent = filled(echo) || filled(echo?.partner);

  /** Section title, with the way to the full list (all notes, whole texts). */
  const listTitle = (title: string, total: number, who: 'mine' | 'partner') => (
    <div className="flex items-center justify-between gap-3">
      <h2 className="hd-caps text-warm-500">{title}</h2>
      {total > 0 && (
        <Link to={`/notes/${who}`} className="flex min-h-[36px] flex-none items-center text-[13px] font-medium text-ink underline-offset-2 hover:underline">
          {t('carnet.see_all')}
        </Link>
      )}
    </div>
  );

  return (
    <div>
      <Header rightLabel={tCommon('nav.carnet').toUpperCase()} />
      <div className="flex flex-col gap-5 px-5 pb-6 pt-2">
        <div>
          <h1 className="text-[30px] font-bold leading-tight tracking-tight text-ink">{t('carnet.title')}</h1>
          <p className="mt-1 text-[13.5px] leading-snug text-warm-500">{t(phasesHidden ? 'carnet.intro_no_echoes' : 'carnet.intro')}</p>
        </div>

        {/* Recent notes — each one opens in the note editor to complete or correct it */}
        <section className="flex flex-col gap-2">
          {listTitle(t('carnet.recent'), notes?.total ?? 0, 'mine')}
          {notes === null ? (
            <div className="loading-shimmer h-24 rounded-[20px]" />
          ) : notes.items.length === 0 ? (
            <p className="rounded-[20px] bg-warm-100 px-4 py-4 text-[13.5px] leading-relaxed text-warm-500">{t('carnet.empty_notes')}</p>
          ) : (
            <NoteList notes={notes.items} editable />
          )}
        </section>

        {partnerList && partnerList.items.length > 0 && (
          <section className="flex flex-col gap-2">
            {listTitle(partnerNotes, partnerList.total, 'partner')}
            <NoteList notes={partnerList.items} />
          </section>
        )}

        {!phasesHidden && <>
        <div>
          <h2 className="text-[20px] font-bold leading-tight tracking-tight text-ink">{t('carnet.echoes_title')}</h2>
          <p className="mt-1 text-[13.5px] leading-snug text-warm-500">
            {t(isHer ? 'title_her' : 'title', { phase: selected ? tPhases(`${selected}.short`).toLowerCase() : '' })}
          </p>
        </div>

        {/* Phase selector */}
        <div className="flex flex-wrap gap-1.5">
          {PHASE_ORDER.map((id) => {
            const active = id === selected;
            return (
              <button
                key={id}
                type="button"
                onClick={() => selectPhase(id)}
                className={`inline-flex items-center gap-1.5 rounded-full border-[0.5px] px-2.5 py-1.5 text-[12px] transition-colors ${
                  active ? 'border-ink bg-ink text-warm-50' : 'border-warm-300 bg-warm-50 text-ink hover:bg-warm-100'
                }`}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: PHASE_HEX[id] }} />
                {tPhases(`${id}.short`)}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="loading-shimmer h-40 rounded-[14px]" />
        ) : !hasContent ? (
          <p className="py-6 text-center text-[13.5px] leading-relaxed text-warm-500">{t('empty')}</p>
        ) : (
          <>
            {filled(echo) && <EchoBlocks echo={echo!} notesTitle={t('notes_title')} />}
            {filled(echo?.partner) && (
              <>
                <h3 className="text-[16px] font-bold text-ink">{partnerNotes}</h3>
                <EchoBlocks echo={echo!.partner!} notesTitle={t('notes_title_partner')} />
              </>
            )}
          </>
        )}
        </>}
      </div>
    </div>
  );
}
