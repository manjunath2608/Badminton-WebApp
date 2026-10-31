import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BracketSlot, KnockoutBracket, Match } from '../../../types';
import { SpectatorBracket } from '../SpectatorBracket';
import { SpectatorMatchCard } from '../SpectatorMatchCard';
import { SpectatorPodium } from '../SpectatorPodium';
import { SpectatorProgressCard } from '../SpectatorStats';
import { SpectatorSkeleton } from '../SpectatorSkeleton';
import { progressPercent } from '../progress';
import { act } from 'react';

afterEach(() => cleanup());

const emptyScore = { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false };
const names = new Map([['a', 'Alpha / One'], ['b', 'Bravo / Two'], ['c', 'Charlie / Three']]);

describe('progressPercent', () => {
  it('never reads 100% while a match is still open', () => {
    expect(progressPercent(199, 200)).toBe(99);
    expect(progressPercent(48, 49)).toBe(98);
    expect(progressPercent(200, 200)).toBe(100);
    expect(progressPercent(0, 0)).toBe(0);
    expect(progressPercent(3, 300)).toBe(1);
  });

  it('the progress ring carries the same number and a readable value text', () => {
    render(<SpectatorProgressCard played={199} total={200} live={1} />);
    const ring = screen.getByRole('progressbar', { name: 'Tournament progress' });
    expect(ring.getAttribute('aria-valuenow')).toBe('99');
    expect(ring.getAttribute('aria-valuetext')).toBe('199 of 200 matches played');
  });
});

describe('SpectatorPodium', () => {
  const placements = [{ place: 1 as const, pairId: 'a', teamName: 'Alpha / One' }, { place: 2 as const, pairId: 'b', teamName: 'Bravo / Two' }];

  it('names what the first team won, and says where 3rd place is decided while the Plate runs', () => {
    render(<SpectatorPodium title="Podium" placements={placements} pendingThird="3rd place is decided in the Silver final." />);
    expect(screen.getByText(/Congratulations to the champions/).textContent).toBe('Congratulations to the champions, Alpha / One!');
    expect(screen.getByText('3rd place is decided in the Silver final.')).toBeTruthy();
  });

  it('the Plate podium honours its own winners', () => {
    render(<SpectatorPodium title="Silver podium" championLabel="Silver winners" placements={placements} />);
    expect(screen.getByText(/Congratulations to the Silver winners/)).toBeTruthy();
  });

  it('does not cut long team names off', () => {
    render(<SpectatorPodium title="Podium" placements={[{ place: 1, pairId: 'a', teamName: 'Harishankar Rajendraparasad / Mallikarjuna yarram' }]} />);
    expect(screen.getAllByText('Harishankar Rajendraparasad / Mallikarjuna yarram').every((el) => !el.className.includes('truncate'))).toBe(true);
  });
});

describe('SpectatorMatchCard walkover', () => {
  const walkover: Match = {
    id: 'm', tournamentId: 't', pair1Id: 'a', pair2Id: 'b', stage: 'group', status: 'forfeit', createdAt: 'x',
    score: { sets: [{ pair1Points: 15, pair2Points: 0, isComplete: true, winnerId: 'a' }], setsWonByPair1: 1, setsWonByPair2: 0, totalPointsPair1: 15, totalPointsPair2: 0, isComplete: true, winnerId: 'a' },
  };
  const props = { tournament: { settings: { pointsPerSet: 15, numberOfSets: 1, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: false } } as never, pairNames: names, isFollowing: () => false, onToggleFollow: () => undefined, now: 0 };

  it('is labelled Walkover, shows the winner and no formality score', () => {
    render(<SpectatorMatchCard {...props} match={walkover} mode="result" />);
    expect(screen.getByText('Walkover')).toBeTruthy();
    expect(screen.queryByText('Forfeit')).toBeNull();
    expect(screen.getByText('(winner)')).toBeTruthy();
    expect(screen.queryByText('15')).toBeNull();
  });

  it('follow stars are 44px tall touch targets and absent for a withdrawn team', () => {
    render(<SpectatorMatchCard {...props} match={walkover} mode="result" isWithdrawn={(id) => id === 'b'} />);
    expect(screen.getByRole('button', { name: 'Follow Alpha / One' }).className).toContain('h-11');
    expect(screen.queryByRole('button', { name: 'Follow Bravo / Two' })).toBeNull();
  });
});

describe('SpectatorBracket slots that lag behind their match', () => {
  const slot = (id: string, stage: BracketSlot['stage'], position: number, extra: Partial<BracketSlot> = {}): BracketSlot => ({ id, stage, position, ...extra } as BracketSlot);
  const bracket: KnockoutBracket = {
    id: 'b', tournamentId: 't', createdAt: 'x',
    slots: [slot('f', 'final', 0, { matchId: 'mf', pair2Id: 'c' })],
  } as KnockoutBracket;
  const live: Match = { id: 'mf', tournamentId: 't', pair1Id: 'a', pair2Id: 'c', stage: 'final', status: 'in_progress', createdAt: 'x', score: { ...emptyScore, setsWonByPair1: 1 } };

  it('names the team the match knows about instead of TBD, with its own sets', () => {
    render(<SpectatorBracket bracket={bracket} getMatch={() => live} pairNames={names} courtNames={new Map()} />);
    expect(screen.getByText('Alpha / One')).toBeTruthy();
    expect(screen.queryByText('TBD')).toBeNull();
  });
});

describe('SpectatorSkeleton', () => {
  it('says what is going on after a while instead of shimmering forever', () => {
    vi.useFakeTimers();
    try {
      render(<SpectatorSkeleton />);
      expect(screen.queryByTestId('spectator-slow')).toBeNull();
      act(() => { vi.advanceTimersByTime(13_000); });
      expect(screen.getByTestId('spectator-slow').textContent).toContain('Still connecting');
    } finally {
      vi.useRealTimers();
    }
  });
});
