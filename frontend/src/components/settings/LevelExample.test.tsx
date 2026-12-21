// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import LevelExample from './LevelExample';

describe('LevelExample', () => {
  it('shows what each level changes', () => {
    const { rerender } = render(<LevelExample level="decouverte" />);
    expect(screen.getByText('Post-ovulatoire')).toBeTruthy();
    expect(screen.getByText(/^La progestérone monte/)).toBeTruthy();
    rerender(<LevelExample level="bases" />);
    expect(screen.queryByText(/^La progestérone monte/)).toBeNull();
    rerender(<LevelExample level="expert" />);
    expect(screen.getByText('Phase lutéale')).toBeTruthy();
    expect(screen.queryByText(/^La progestérone monte/)).toBeNull();
  });
});
