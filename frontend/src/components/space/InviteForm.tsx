// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, ApiError } from '../../api/client';
import type { SpaceStatus } from '../../api/client';
import { apiErrorDetail } from '../../lib/space';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** E-mail field + send button. Maps backend errors to readable messages. */
export default function InviteForm({
  label,
  cta,
  initialEmail = '',
  onSent,
}: {
  label: string;
  cta: string;
  initialEmail?: string;
  onSent: (status: SpaceStatus, email: string) => void;
}) {
  const { t } = useTranslation('space');
  const [email, setEmail] = useState(initialEmail);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    const value = email.trim();
    if (!value) return;
    if (!EMAIL.test(value)) {
      setError(t('errors.invalid_email'));
      return;
    }
    setSending(true);
    setError(null);
    try {
      const status = await api.space.invite(value);
      onSent(status, value);
    } catch (err) {
      const code = err instanceof ApiError && err.status === 422
        ? 'invalid_email'
        : apiErrorDetail(err)?.replace(/^error\./, '');
      const known = ['invalid_email', 'resend_too_soon', 'invite_self', 'invite_limit', 'space_complete', 'email_send_failed'];
      setError(t(`errors.${code && known.includes(code) ? code : 'generic'}`));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="invite-email" className="text-[13px] font-medium text-ink-soft">{label}</label>
      <input
        id="invite-email"
        type="email"
        inputMode="email"
        autoComplete="off"
        autoCapitalize="none"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && void send()}
        className="w-full rounded-[12px] border border-warm-300 bg-warm-50 px-3.5 py-3 text-[16px] text-ink outline-none focus:border-ink"
      />
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      <button
        type="button"
        onClick={send}
        disabled={sending || !email.trim()}
        className="min-h-[46px] rounded-[12px] bg-ink px-5 text-[14px] font-medium text-warm-50 disabled:opacity-50"
      >
        {cta}
      </button>
    </div>
  );
}
