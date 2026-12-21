// SPDX-License-Identifier: AGPL-3.0-or-later
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { api } from '../../api/client';
import type { SpaceStatus } from '../../api/client';
import SharingReminder from './SharingReminder';

const KEY = 'herday-sharing-reminder-u1';
const DAY = 86_400_000;
const daysAhead = () => Math.round((Number(localStorage.getItem(KEY)) - Date.now()) / DAY);

function renderReminder(withPartner = true) {
  const members = [{ id: 'u1', email: 'elle@example.com', is_me: true }];
  if (withPartner) members.push({ id: 'u2', email: 'tom@example.com', is_me: false });
  const get = vi.spyOn(api.space, 'get').mockResolvedValue({ is_owner: true, members } as unknown as SpaceStatus);
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<SharingReminder userId="u1" />} />
        <Route path="/settings" element={<p>REGLAGES</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return get;
}

describe('SharingReminder', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('stays silent the first month', async () => {
    renderReminder();
    await waitFor(() => expect(daysAhead()).toBe(30));
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('asks nothing of the server before the date', () => {
    localStorage.setItem(KEY, String(Date.now() + DAY));
    expect(renderReminder()).not.toHaveBeenCalled();
  });

  it('when due, says who sees her cycle; closing waits three months', async () => {
    localStorage.setItem(KEY, String(Date.now() - DAY));
    renderReminder();
    expect(await screen.findByText(/tom@example\.com/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Je continue' }));
    expect(screen.queryByText(/tom@example\.com/)).toBeNull();
    expect(daysAhead()).toBe(90);
  });

  it('leads to the sharing settings', async () => {
    localStorage.setItem(KEY, String(Date.now() - DAY));
    renderReminder();
    await userEvent.click(await screen.findByRole('button', { name: 'Revoir le partage' }));
    expect(await screen.findByText('REGLAGES')).toBeTruthy();
  });

  it('shows nothing when she shares with nobody', async () => {
    localStorage.setItem(KEY, String(Date.now() - DAY));
    renderReminder(false);
    await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull());
    expect(screen.queryByRole('button')).toBeNull();
  });
});
