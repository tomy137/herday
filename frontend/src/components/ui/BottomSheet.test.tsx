// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BottomSheet from './BottomSheet';

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Ouvrir</button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Quand ses règles ont-elles commencé ?">
        <button type="button">Aujourd'hui</button>
        <button type="button">Hier</button>
      </BottomSheet>
    </>
  );
}

describe('BottomSheet', () => {
  it('is announced as a modal dialog named by its title', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Ouvrir' }));
    const dialog = screen.getByRole('dialog', { name: 'Quand ses règles ont-elles commencé ?' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(dialog);
  });

  it('keeps Tab inside, closes on Escape and gives the focus back', async () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Ouvrir' });
    await userEvent.click(opener);
    await userEvent.tab(); // close button
    await userEvent.tab(); // Aujourd'hui
    await userEvent.tab(); // Hier
    await userEvent.tab(); // wraps to the close button
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fermer' }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('closes with its button', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Ouvrir' }));
    await userEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
