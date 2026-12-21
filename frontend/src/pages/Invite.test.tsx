// SPDX-License-Identifier: AGPL-3.0-or-later
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import type { User } from '../api/client';
import Invite from './Invite';

const auth = vi.hoisted(() => ({
  user: null as Partial<User> | null,
  logout: vi.fn(),
  refreshUser: vi.fn(),
}));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth }));

const INFO = { inviter_email: 'tom@example.com', invitee_email: 'nina@example.com', invitee_role: 'menstruating' as const, inviter_since: '2026-02-25' };
const conflict = (detail: string) => new ApiError(409, JSON.stringify({ detail }));

function renderInvite() {
  return render(
    <MemoryRouter initialEntries={['/invite/TOKEN']}>
      <Routes>
        <Route path="/invite/:token" element={<Invite />} />
        <Route path="/onboarding" element={<p>ONBOARDING</p>} />
        <Route path="/" element={<p>HOME</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Invite page', () => {
  beforeEach(() => {
    auth.user = null;
    vi.spyOn(api.space, 'inviteInfo').mockResolvedValue(INFO);
  });

  it('says what he sees and never sees', async () => {
    renderInvite();
    expect(await screen.findByText('tom@example.com voudrait suivre ton cycle')).toBeTruthy();
    expect(screen.getByText(/^Il l'utilise depuis le 25 février 2026 \(\d+ mois\)\.$/)).toBeTruthy();
    expect(screen.getByText("Ce qu'il voit")).toBeTruthy();
    expect(screen.getByText("Ce qu'il ne voit jamais")).toBeTruthy();
  });

  it('signed out: one click accepts with the link alone, then short onboarding', async () => {
    const one = vi.spyOn(api.space, 'acceptAndLogin').mockResolvedValue({ access_token: 'a', token_type: 'bearer' } as never);
    const plain = vi.spyOn(api.space, 'accept');
    renderInvite();
    await userEvent.click(await screen.findByRole('button', { name: "J'accepte" }));
    expect(one).toHaveBeenCalledWith('TOKEN', undefined);
    expect(plain).not.toHaveBeenCalled();
    expect(await screen.findByText('ONBOARDING')).toBeTruthy();
  });

  it('signed in with the invited address: plain acceptance, no second onboarding', async () => {
    auth.user = { email: 'Nina@example.com', role: 'menstruating' };
    const plain = vi.spyOn(api.space, 'accept').mockResolvedValue(undefined as never);
    renderInvite();
    await userEvent.click(await screen.findByRole('button', { name: "J'accepte" }));
    expect(plain).toHaveBeenCalledWith('TOKEN', undefined);
    expect(await screen.findByText('HOME')).toBeTruthy();
  });

  it('both have a history: she sees what each holds, then chooses', async () => {
    vi.spyOn(api.space, 'inviteHistories').mockResolvedValue({
      yours: { count: 3, first: '2026-05-16', last: '2026-12-03' },
      theirs: { count: 11, first: '2026-02-23', last: '2026-12-04' },
      added: 8,
    });
    const one = vi
      .spyOn(api.space, 'acceptAndLogin')
      .mockRejectedValueOnce(conflict('error.history_choice_required'))
      .mockResolvedValueOnce({ access_token: 'a', token_type: 'bearer' } as never);
    renderInvite();
    await userEvent.click(await screen.findByRole('button', { name: "J'accepte" }));
    expect(await screen.findByText('3 dates, du 16 mai 2026 au 3 décembre 2026')).toBeTruthy();
    expect(screen.getByText('11 dates, du 23 février 2026 au 4 décembre 2026')).toBeTruthy();
    expect(screen.getByText(/^8 dates s'ajoutent aux tiennes/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Garder seulement les miennes' }));
    expect(one).toHaveBeenLastCalledWith('TOKEN', 'mine');
  });

  it('already in a couple / dead link', async () => {
    vi.spyOn(api.space, 'acceptAndLogin').mockRejectedValue(conflict('error.already_in_couple'));
    renderInvite();
    await userEvent.click(await screen.findByRole('button', { name: "J'accepte" }));
    expect(await screen.findByText(/partages déjà ton espace/)).toBeTruthy();
  });

  it('declining is calm and never needs an account', async () => {
    const decline = vi.spyOn(api.space, 'decline').mockResolvedValue(undefined as never);
    renderInvite();
    await userEvent.click(await screen.findByRole('button', { name: 'Je refuse' }));
    expect(decline).toHaveBeenCalledWith('TOKEN');
    expect(await screen.findByText("C'est noté.")).toBeTruthy();
    expect(screen.getByText(/aucune notification/)).toBeTruthy();
  });

  it('unknown link', async () => {
    vi.spyOn(api.space, 'inviteInfo').mockRejectedValue(new ApiError(404, '{"detail":"error.invite_not_found"}'));
    renderInvite();
    expect(await screen.findByText('Invitation introuvable')).toBeTruthy();
  });

  it('wrong account: warns and offers to switch', async () => {
    auth.user = { email: 'eve@example.com' };
    renderInvite();
    expect(await screen.findByText(/Tu es connecté·e avec eve@example.com/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Changer de compte' }));
    expect(auth.logout).toHaveBeenCalled();
  });
});
