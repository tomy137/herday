// SPDX-License-Identifier: AGPL-3.0-or-later
import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { api } from '../../api/client';
import WellbeingCard from './WellbeingCard';

function renderCard() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<WellbeingCard />} />
        <Route path="/aide" element={<p>PAGE AIDE</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('WellbeingCard', () => {
  let answer: MockInstance<typeof api.wellbeing.answer>;
  beforeEach(() => {
    answer = vi.spyOn(api.wellbeing, 'answer').mockResolvedValue(undefined);
  });

  it('shows nothing when not due (or on error)', async () => {
    vi.spyOn(api.wellbeing, 'due').mockResolvedValue({ due: false });
    const { container } = renderCard();
    await Promise.resolve();
    expect(container.textContent).toBe('');
  });

  it('never says « violence » on its face', async () => {
    vi.spyOn(api.wellbeing, 'due').mockResolvedValue({ due: true });
    const { container } = renderCard();
    await screen.findByText('Et toi, ça va ?');
    expect(container.textContent?.toLowerCase()).not.toContain('violen');
  });

  it('a worrying answer opens the help page', async () => {
    vi.spyOn(api.wellbeing, 'due').mockResolvedValue({ due: true });
    renderCard();
    await userEvent.click(await screen.findByRole('button', { name: /J'ai peur/ }));
    expect(answer).toHaveBeenCalledWith('rouge');
    expect(await screen.findByText('PAGE AIDE')).toBeTruthy();
  });

  it('a good answer thanks, « plus tard » just hides', async () => {
    vi.spyOn(api.wellbeing, 'due').mockResolvedValue({ due: true });
    const first = renderCard();
    await userEvent.click(await screen.findByRole('button', { name: /^Bien/ }));
    expect(answer).toHaveBeenCalledWith('vert');
    expect(await screen.findByText(/Merci/)).toBeTruthy();
    first.unmount();

    const { container } = renderCard();
    await userEvent.click(await screen.findByRole('button', { name: 'Plus tard' }));
    expect(answer).toHaveBeenLastCalledWith(null);
    expect(container.textContent).toBe('');
  });
});
