import { describe, it, expect } from 'vitest';
import { getForfeitScoring } from '../../utils/scoring/forfeitScoring';
import type { Match, MatchStage, TournamentSettings } from '../../types';

function makeMatch(stage: MatchStage): Match {
  return {
    id: 'm1',
    tournamentId: 't1',
    pair1Id: 'p1',
    pair2Id: 'p2',
    status: 'scheduled',
    stage,
    score: {
      sets: [],
      setsWonByPair1: 0,
      setsWonByPair2: 0,
      totalPointsPair1: 0,
      totalPointsPair2: 0,
      isComplete: false,
    },
    createdAt: '2026-07-20T09:00:00.000Z',
  };
}

function settings(overrides: Partial<TournamentSettings> = {}): TournamentSettings {
  return {
    pointsPerSet: 21,
    numberOfSets: 3,
    deuceRule: 'standard',
    pairsAdvancingPerGroup: 1,
    thirdPlacePlayoff: false,
    ...overrides,
  };
}

describe('getForfeitScoring', () => {
  it('uses the tournament points and majority sets for a standard best-of-3 group match', () => {
    expect(getForfeitScoring(makeMatch('group'), settings())).toEqual({
      setsToWin: 2,
      pointsPerSet: 21,
    });
  });

  it('records a single 11-point set for an 11-point single-set tournament', () => {
    expect(
      getForfeitScoring(makeMatch('group'), settings({ pointsPerSet: 11, numberOfSets: 1 }))
    ).toEqual({ setsToWin: 1, pointsPerSet: 11 });
  });

  it('awards 3 sets for a best-of-5 tournament', () => {
    expect(
      getForfeitScoring(makeMatch('group'), settings({ numberOfSets: 5 }))
    ).toEqual({ setsToWin: 3, pointsPerSet: 21 });
  });

  it('treats the 2-sets + kill-game format as 2 sets to win', () => {
    expect(
      getForfeitScoring(
        makeMatch('group'),
        settings({ pointsPerSet: 15, numberOfSets: 2, allowMatchDraws: false })
      )
    ).toEqual({ setsToWin: 2, pointsPerSet: 15 });
  });

  it('awards both sets when 2 sets with draws are configured', () => {
    expect(
      getForfeitScoring(
        makeMatch('group'),
        settings({ numberOfSets: 2, allowMatchDraws: true })
      )
    ).toEqual({ setsToWin: 2, pointsPerSet: 21 });
  });

  it('uses knockout setting overrides for bracket matches', () => {
    const withKnockout = settings({
      knockoutSettings: {
        pointsPerSet: 15,
        numberOfSets: 1,
        deuceRule: 'no_deuce',
      },
    });
    expect(getForfeitScoring(makeMatch('final'), withKnockout)).toEqual({
      setsToWin: 1,
      pointsPerSet: 15,
    });
  });

  it('always records a single set for knockout round-robin matches', () => {
    const withKnockout = settings({
      pointsPerSet: 21,
      knockoutSettings: {
        pointsPerSet: 15,
        numberOfSets: 3,
        deuceRule: 'standard',
      },
    });
    expect(getForfeitScoring(makeMatch('knockout_round_robin'), withKnockout)).toEqual({
      setsToWin: 1,
      pointsPerSet: 15,
    });
    expect(getForfeitScoring(makeMatch('knockout_round_robin'), settings())).toEqual({
      setsToWin: 1,
      pointsPerSet: 21,
    });
  });
});
