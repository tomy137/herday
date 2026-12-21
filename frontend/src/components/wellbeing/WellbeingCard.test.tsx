// SPDX-License-Identifier: AGPL-3.0-or-later
import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { api } from '../../api/client';
import WellbeingCard from './WellbeingCard';

function renderCard(item: number | null) {
  vi.spyOn(api.wellbeing, 'due').mockResolvedValue({ due: item !== null, item });
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<WellbeingCard />} />
        <Route path="/aide" element={<p>PAGE AIDE</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));

describe('WellbeingCard', () => {
  let answer: MockInstance<typeof api.wellbeing.answer>;
  beforeEach(() => {
    answer = vi.spyOn(api.wellbeing, 'answer').mockResolvedValue({ help: false });
  });

  it('shows nothing when not due', async () => {
    const { container } = renderCard(null);
    await Promise.resolve();
    expect(container.textContent).toBe('');
  });

  it('keeps the question hidden until she opens it', async () => {
    const { container } = renderCard(23);
    await screen.findByText('Et toi, ça va ?');
    expect(container.textContent).not.toMatch(/violen|sexuel/i);
    await click('Voir la question');
    expect(container.textContent).toMatch(/relations sexuelles/);
  });

  it('a reassuring answer just thanks', async () => {
    renderCard(1);
    await click('Voir la question');
    await click('Oui');
    expect(answer).toHaveBeenCalledWith(1, true);
    expect(await screen.findByText(/Merci/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a middle-zone « oui » suggests talking, without forcing the page', async () => {
    renderCard(9);
    await click('Voir la question');
    await click('Oui');
    expect(screen.queryByText('PAGE AIDE')).toBeNull();
    await click('Voir à qui en parler');
    expect(await screen.findByText('PAGE AIDE')).toBeTruthy();
  });

  it('a red-zone « oui » opens the help page', async () => {
    renderCard(18);
    await click('Voir la question');
    await click('Oui');
    expect(answer).toHaveBeenCalledWith(18, true);
    expect(await screen.findByText('PAGE AIDE')).toBeTruthy();
  });

  it('opens the help page when her answers add up, even in the middle zone', async () => {
    answer.mockResolvedValue({ help: true });
    renderCard(9);
    await click('Voir la question');
    await click('Oui');
    expect(await screen.findByText('PAGE AIDE')).toBeTruthy();
  });

  it('« plus tard » hides the card', async () => {
    const { container } = renderCard(4);
    await click('Plus tard');
    expect(answer).toHaveBeenLastCalledWith(4, null);
    expect(container.textContent).toBe('');
  });
});
