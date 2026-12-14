// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import InlineConfirm from './InlineConfirm';

describe('InlineConfirm', () => {
  it('asks, then confirms or cancels', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<InlineConfirm message="Sûr ?" confirmLabel="Effacer" onConfirm={onConfirm} onCancel={onCancel} />);
    expect(screen.getByText('Sûr ?')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(onCancel).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: 'Effacer' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('blocks a double confirm while busy', () => {
    render(<InlineConfirm message="x" confirmLabel="Effacer" busy onConfirm={() => {}} onCancel={() => {}} />);
    expect((screen.getByRole('button', { name: 'Effacer' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
