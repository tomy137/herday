// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import type { InviteInfo } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { apiErrorDetail } from '../lib/space';

type Stage = 'loading' | 'not_found' | 'intro' | 'code' | 'choice' | 'declined' | 'already' | 'error';

function Card({ children }: { children: ReactNode }) {
  return <div className="rounded-[20px] bg-warm-100 px-4 py-4">{children}</div>;
}

/**
 * Public page behind the invitation e-mail. She (or he, when she invites him)
 * reads exactly what the partner will and won't see, then accepts or declines.
 * Declining needs no account and is never reported to the inviter.
 */
export default function Invite() {
  const { token = '' } = useParams();
  const { t } = useTranslation('space');
  const { user, login, logout, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [stage, setStage] = useState<Stage>('loading');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.space.inviteInfo(token)
      .then((i) => { setInfo(i); setStage('intro'); })
      .catch(() => setStage('not_found'));
  }, [token]);

  const accept = async (keep?: 'theirs' | 'mine') => {
    setBusy(true);
    try {
      await api.space.accept(token, keep);
      await refreshUser();
      navigate('/', { replace: true });
    } catch (err) {
      const detail = apiErrorDetail(err);
      if (detail === 'error.history_choice_required') setStage('choice');
      else if (detail === 'error.already_in_couple') setStage('already');
      else if (detail === 'error.invite_not_found') setStage('not_found');
      else setStage('error');
    } finally {
      setBusy(false);
    }
  };

  const startAccept = async () => {
    if (!info) return;
    if (user) {
      await accept();
      return;
    }
    setBusy(true);
    try {
      await api.auth.sendMagicLink(info.invitee_email);
      setStage('code');
    } catch {
      setStage('error');
    } finally {
      setBusy(false);
    }
  };

  const confirmCode = async () => {
    if (!info || !code.trim()) return;
    setBusy(true);
    try {
      await login(code.trim(), info.invitee_email);
    } catch {
      setBusy(false);
      setStage('error');
      return;
    }
    setBusy(false);
    await accept();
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
  const forHer = info?.invitee_role === 'menstruating';
  const wrongAccount = !!user && !!info && user.email.toLowerCase() !== info.invitee_email.toLowerCase();

  const primary = 'min-h-[50px] w-full rounded-[14px] bg-ink px-5 text-[15px] font-semibold text-warm-50 disabled:opacity-50';
  const secondary = 'min-h-[50px] w-full rounded-[14px] border border-warm-300 px-5 text-[15px] font-medium text-ink disabled:opacity-50';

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
  } else if (stage === 'choice') {
    content = (
      <>
        <h1 className="text-[24px] font-bold leading-tight text-ink">{t('invite_page.choice_title')}</h1>
        <p className="text-[14.5px] leading-relaxed text-ink-soft">{t('invite_page.choice_body', { inviter })}</p>
        <button type="button" disabled={busy} className={primary} onClick={() => accept('theirs')}>
          {t('invite_page.keep_theirs', { inviter })}
        </button>
        <button type="button" disabled={busy} className={secondary} onClick={() => accept('mine')}>
          {t('invite_page.keep_mine')}
        </button>
      </>
    );
  } else if (stage === 'code' && info) {
    content = (
      <>
        <p className="text-[14.5px] leading-relaxed text-ink-soft">{t('invite_page.code_intro', { email: info.invitee_email })}</p>
        <label htmlFor="invite-code" className="text-[13px] font-medium text-ink-soft">{t('invite_page.code_label')}</label>
        <input
          id="invite-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          onKeyDown={(e) => e.key === 'Enter' && void confirmCode()}
          className="w-full rounded-[14px] border border-warm-300 bg-warm-100 px-3.5 py-3 text-center text-[22px] tracking-[0.3em] text-ink outline-none focus:border-ink"
        />
        <button type="button" disabled={busy || code.length < 6} className={primary} onClick={confirmCode}>
          {t('invite_page.confirm')}
        </button>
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
        {forHer && (
          <div className="flex flex-col gap-2.5">
            <Card>
              <div className="text-[14px] font-bold text-ink">{t('invite_page.sees_title')}</div>
              <p className="mt-1 text-[13.5px] leading-snug text-ink-soft">{t('invite_page.sees')}</p>
            </Card>
            <Card>
              <div className="text-[14px] font-bold text-ink">{t('invite_page.not_sees_title')}</div>
              <p className="mt-1 text-[13.5px] leading-snug text-ink-soft">{t('invite_page.not_sees')}</p>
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
            <button type="button" disabled={busy} className={primary} onClick={startAccept}>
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
