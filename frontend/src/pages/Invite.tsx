// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import type { HistoryChoice, HistorySummary, InviteHistories, InviteInfo } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { parseDate } from '../lib/date-utils';
import { apiErrorDetail, sinceText } from '../lib/space';

type Stage = 'loading' | 'not_found' | 'intro' | 'choice' | 'declined' | 'already' | 'error';

function Card({ children }: { children: ReactNode }) {
  return <div className="rounded-[20px] bg-warm-100 px-4 py-4">{children}</div>;
}

/** « a · b · c » from the i18n files, one line each. */
function Points({ text }: { text: string }) {
  return (
    <ul className="mt-1 flex list-disc flex-col gap-1 pl-4 text-[13.5px] leading-snug text-ink-soft">
      {text.split(' · ').map((x) => <li key={x}>{x}</li>)}
    </ul>
  );
}

/**
 * Public page behind the invitation e-mail. She (or he, when she invites him)
 * reads exactly what the partner will and won't see, then accepts or declines.
 * Declining needs no account and is never reported to the inviter.
 */
export default function Invite() {
  const { token = '' } = useParams();
  const { t, i18n } = useTranslation('space');
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [stage, setStage] = useState<Stage>('loading');
  const [histories, setHistories] = useState<InviteHistories | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.space.inviteInfo(token)
      .then((i) => { setInfo(i); setStage('intro'); })
      .catch(() => setStage('not_found'));
  }, [token]);

  /**
   * Accept. Signed out: the link alone signs her in (it reached her mailbox,
   * like a magic link) — no second e-mail. Signed in with the invited
   * address: plain acceptance.
   */
  const accept = async (keep?: HistoryChoice) => {
    setBusy(true);
    try {
      if (user) await api.space.accept(token, keep);
      else await api.space.acceptAndLogin(token, keep);
      await refreshUser();
      // Short welcome for a brand-new account; someone who already used the
      // app (had picked a role) goes straight home.
      navigate(user?.role ? '/' : '/onboarding?joined=1', { replace: true });
    } catch (err) {
      const detail = apiErrorDetail(err);
      if (detail === 'error.history_choice_required') {
        // Never ask her to choose blindly: no figures, no choice.
        try {
          const found = await api.space.inviteHistories(token);
          setHistories(found);
          setStage(found ? 'choice' : 'error');
        } catch {
          setStage('error');
        }
      } else if (detail === 'error.already_in_couple') setStage('already');
      else if (detail === 'error.invite_not_found') setStage('not_found');
      else setStage('error');
    } finally {
      setBusy(false);
    }
  };

  const decline = async () => {
    setBusy(true);
    try {
      await api.space.decline(token);
      setStage('declined');
    } catch {
      setStage('error');
    } finally {
      setBusy(false);
    }
  };

  const inviter = info?.inviter_email ?? '';
  const since = info?.inviter_since ? sinceText(t, i18n.language, info.inviter_since) : null;
  const forHer = info?.invitee_role === 'menstruating';
  const wrongAccount = !!user && !!info && user.email.toLowerCase() !== info.invitee_email.toLowerCase();

  const primary = 'min-h-[50px] w-full rounded-[14px] bg-ink px-5 text-[15px] font-semibold text-warm-50 disabled:opacity-50';
  const secondary = 'min-h-[50px] w-full rounded-[14px] border border-warm-300 px-5 text-[15px] font-medium text-ink disabled:opacity-50';

  const day = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' }).format(parseDate(iso));
  const summary = ({ count, first, last }: HistorySummary) =>
    t('invite_page.choice_dates', { count, first: day(first), last: day(last) });

  let content: ReactNode;
  if (stage === 'loading') {
    content = <p className="text-warm-500">{t('invite_page.loading')}</p>;
  } else if (stage === 'not_found') {
    content = (
      <>
        <h1 className="text-[26px] font-bold leading-tight text-ink">{t('invite_page.not_found_title')}</h1>
        <p className="text-[14.5px] leading-relaxed text-ink-soft">{t('invite_page.not_found_body')}</p>
      </>
    );
  } else if (stage === 'declined') {
    content = (
      <>
        <h1 className="text-[26px] font-bold leading-tight text-ink">{t('invite_page.declined_title')}</h1>
        {forHer && <p className="text-[14.5px] leading-relaxed text-ink-soft">{t('invite_page.declined_body')}</p>}
      </>
    );
  } else if (stage === 'already') {
    content = <p className="text-[14.5px] leading-relaxed text-ink">{t('invite_page.already_in_couple')}</p>;
  } else if (stage === 'error') {
    content = (
      <>
        <p className="text-[14.5px] leading-relaxed text-danger">{t('invite_page.error')}</p>
        <button type="button" className={secondary} onClick={() => setStage('intro')}>←</button>
      </>
    );
  } else if (stage === 'choice' && histories) {
    content = (
      <>
        <h1 className="text-[24px] font-bold leading-tight text-ink">{t('invite_page.choice_title')}</h1>
        <p className="text-[14.5px] leading-relaxed text-ink-soft">{t('invite_page.choice_body')}</p>
        <Card>
          <div className="text-[14px] font-bold text-ink">{t('invite_page.choice_yours')}</div>
          <p className="mt-1 text-[13.5px] leading-snug text-ink-soft">{summary(histories.yours)}</p>
          <div className="mt-3 break-words text-[14px] font-bold text-ink">{t('invite_page.choice_theirs', { inviter })}</div>
          <p className="mt-1 text-[13.5px] leading-snug text-ink-soft">{summary(histories.theirs)}</p>
        </Card>
        <div className="flex flex-col gap-2">
          <button type="button" disabled={busy} className={primary} aria-describedby="choice-both" onClick={() => accept('both')}>
            {t('invite_page.keep_both')}
          </button>
          <p id="choice-both" className="px-1 text-[13px] leading-snug text-ink-soft">
            {t('invite_page.keep_both_hint', { count: histories.added })}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <button type="button" disabled={busy} className={secondary} aria-describedby="choice-mine" onClick={() => accept('mine')}>
            {t('invite_page.keep_mine')}
          </button>
          <p id="choice-mine" className="px-1 text-[13px] leading-snug text-ink-soft">{t('invite_page.keep_mine_hint')}</p>
        </div>
      </>
    );
  } else if (info) {
    content = (
      <>
        <h1 className="text-[26px] font-bold leading-tight text-ink">
          {forHer ? t('invite_page.her_title', { inviter }) : t('invite_page.partner_title', { inviter })}
        </h1>
        <p className="text-[14.5px] leading-relaxed text-ink-soft">
          {forHer ? t('invite_page.her_body', { inviter }) : t('invite_page.partner_body')}
        </p>
        {forHer && since && (
          <p className="text-[14.5px] font-semibold leading-relaxed text-ink">{t('invite_page.since', { date: since })}</p>
        )}
        {forHer && (
          <div className="flex flex-col gap-2.5">
            <Card>
              <div className="text-[14px] font-bold text-ink">{t('invite_page.sees_title')}</div>
              <Points text={t('invite_page.sees')} />
            </Card>
            <Card>
              <div className="text-[14px] font-bold text-ink">{t('invite_page.example_title')}</div>
              <p className="mt-1 text-[13.5px] leading-snug text-ink-soft">{t('invite_page.example')}</p>
            </Card>
            <Card>
              <div className="text-[14px] font-bold text-ink">{t('invite_page.not_sees_title')}</div>
              <Points text={t('invite_page.not_sees')} />
            </Card>
            <Card>
              <div className="text-[14px] font-bold text-ink">{t('invite_page.you_get_title')}</div>
              <p className="mt-1 text-[13.5px] leading-snug text-ink-soft">{t('invite_page.you_get')}</p>
            </Card>
          </div>
        )}
        {wrongAccount ? (
          <>
            <p className="text-[14px] leading-relaxed text-danger">{t('invite_page.wrong_account', { email: user!.email })}</p>
            <button type="button" className={secondary} onClick={() => void logout()}>{t('invite_page.logout')}</button>
          </>
        ) : (
          <div className="flex flex-col gap-2.5">
            <button type="button" disabled={busy} className={primary} onClick={() => accept()}>
              {forHer ? t('invite_page.accept') : t('invite_page.join')}
            </button>
            <button type="button" disabled={busy} className={secondary} onClick={decline}>
              {t('invite_page.decline')}
            </button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-warm-50">
      <div className="mx-auto flex max-w-md flex-col gap-4 px-5 pb-12 pt-[calc(2.5rem+var(--safe-area-inset-top,env(safe-area-inset-top)))]">
        <div className="mb-2 text-[22px] font-bold tracking-tight text-ink">HerDays</div>
        {content}
      </div>
    </div>
  );
}
