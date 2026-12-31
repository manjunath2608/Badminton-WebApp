import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import type { Pair, Tournament } from '../../types';
import { WinnerPodium } from '../WinnerPodium';
import { MyNextMatch } from '../spectator/MyNextMatch';

afterEach(() => cleanup());

const placements = [
  { place: 1 as const, pairId: 'a', teamName: 'Manjunath Kollukuduru / Leela Sharma' },
  { place: 2 as const, pairId: 'b', teamName: 'Zoya Ahmed / Priyanka Nair' },
  { place: 3 as const, pairId: 'c', teamName: 'Alexander Lindqvist / Bartholomew Chen' },
];

describe('WinnerPodium', () => {
  it('shows full winner names, stacked, never truncated to a few letters', () => {
    const { container } = render(<WinnerPodium placements={placements} compact subtitle="Men's Doubles" />);
    for (const p of placements) {
      const name = screen.getByText(p.teamName);
      expect(name.className).toContain('break-words');
      expect(name.className).not.toContain('truncate');
      // Medal, label and name stack vertically so the name gets the full card width.
      expect(name.parentElement?.className).toContain('flex-col');
    }
    expect(container.textContent).not.toContain('…');
  });
});

describe('MyNextMatch hint variant (before the draw)', () => {
  it('collapses to a one-line hint with the pair picker', () => {
    const pair = { id: 'a', tournamentId: 't1', teamName: 'Alpha / One' } as Pair;
    const tournament = { id: 't1', name: 'Spring Test', categoryLabel: "Men's Doubles" } as Tournament;
    render(
      <MemoryRouter>
        <MyNextMatch
          rootId="t1" underway={false} pairs={[pair]} pairRecords={{ a: pair }}
          tournaments={[tournament]} groups={[]} matches={[]} displayMatches={[]}
          names={new Map([['a', 'Alpha / One']])} variant="hint"
        />
      </MemoryRouter>,
    );
    expect(screen.getByText(/choose your pair and your schedule will appear here once the draw is out/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /choose my pair/i })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'My next match' })).toBeNull();
  });
});
