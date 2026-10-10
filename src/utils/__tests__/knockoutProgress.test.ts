import { describe, expect, it } from 'vitest';
import type { KnockoutBracket, Match, Tournament } from '../../types';
import { getKnockoutProgress } from '../knockoutProgress';

const bracket = (id: string, matchIds: string[]): KnockoutBracket => ({
  id, tournamentId: 't', createdAt: 'x',
  slots: matchIds.map((matchId, i) => ({ id: `${id}-${i}`, stage: i === matchIds.length - 1 ? 'final' : 'semifinal', position: i, matchId })),
});
const match = (id: string, status: Match['status'], extra: Partial<Match> = {}): Match => ({
  id, tournamentId: 't', pair1Id: 'a', pair2Id: 'b', status, stage: 'semifinal',
  score: { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false },
  createdAt: 'x', ...extra,
});

describe('getKnockoutProgress', () => {
  it('counts main and plate separately and skips byes', () => {
    const t = {
      id: 't', settings: { knockoutSettings: { plateLabel: 'Silver' } },
      knockoutBracket: bracket('m', ['m1', 'm2']), plateBracket: bracket('p', ['p1', 'p2', 'p3']),
    } as unknown as Tournament;
    const matches = [
      match('m1', 'completed'), match('m2', 'scheduled'),
      match('p1', 'completed', { bracket: 'plate', isBye: true }), match('p2', 'forfeit', { bracket: 'plate' }), match('p3', 'in_progress', { bracket: 'plate' }),
    ];
    expect(getKnockoutProgress(t, matches)).toEqual({
      main: { done: 1, total: 2 },
      plate: { done: 1, total: 2, label: 'Silver' },
    });
  });

  it('has no plate entry without a plate bracket', () => {
    const t = { id: 't', settings: {}, knockoutBracket: bracket('m', ['m1']) } as unknown as Tournament;
    expect(getKnockoutProgress(t, [match('m1', 'completed')]).plate).toBeUndefined();
  });
});
