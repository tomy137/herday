// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { api } from '../api/client';
import type { User } from '../api/client';
import { AuthProvider, useAuth } from './AuthContext';

function Role() {
  const { user } = useAuth();
  return <p>{user ? user.role : 'signed out'}</p>;
}

describe('AuthProvider', () => {
  afterEach(() => vi.restoreAllMocks());

  it('re-reads the profile when the app comes back to the front', async () => {
    // Consent given on the web while the app was open with the old role.
    const me = vi.spyOn(api.users, 'me').mockResolvedValueOnce({ role: 'observer' } as User);
    render(<AuthProvider><Role /></AuthProvider>);
    await screen.findByText('observer');
    me.mockResolvedValueOnce({ role: 'menstruating' } as User);
    fireEvent(window, new Event('focus'));
    expect(await screen.findByText('menstruating')).toBeTruthy();
  });

  it('keeps the session when that refresh fails', async () => {
    const me = vi.spyOn(api.users, 'me').mockResolvedValueOnce({ role: 'observer' } as User);
    render(<AuthProvider><Role /></AuthProvider>);
    await screen.findByText('observer');
    me.mockRejectedValueOnce(new Error('offline'));
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(me).toHaveBeenCalledTimes(2));
    expect(screen.getByText('observer')).toBeTruthy();
  });
});
