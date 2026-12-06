import { describe, expect, it } from 'vitest';
import type { KnockoutBracket, Match, Pair, Tournament } from '../../types';
import { getMyNextMatch } from '../myNextMatch';

const pair: Pair = { id: 'a', teamName: 'Alpha', tournamentId: 'mixed', isActive: true, createdAt: '', player1: { id: '1', name: '' }, player2: { id: '2', name: '' } };
const tournament: Tournament = { id: 'mixed', name: 'Mixed', numberOfCourts: 1, date: '', venue: '', status: 'group_stage', createdAt: '', updatedAt: '',
  settings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', thirdPlacePlayoff: false, pairsAdvancingPerGroup: 1 } };
const semi: Match = { id: 'early', tournamentId: 'mixed', stage: 'semifinal', status: 'scheduled', pair1Id: 'a', pair2Id: 'b', createdAt: '',
  score: { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false } };
const base = { pair, tournament, matches: [], names: new Map([['a','Alpha'], ['b','Bravo']]), groups: [], finished: false };
const bracket: KnockoutBracket = { id: 'draw', tournamentId: 'mixed', slots: [{ id: 'slot', matchId: 'early', stage: 'semifinal', position: 0 }], createdAt: '' };
const f = { match: semi, label: 'Semi-Final 1', sides: ['Alpha', 'Group B #1'], ready: false, groupIds: ['ga', 'gb'] };

describe('My next match', () => {
  it('distinguishes a possible group seed from a known opponent and retains the shared link after publishing', () => {
    const draw = { bracket, fixtures: [f], conflict: false };
    const possible = getMyNextMatch({ ...base, draw });
    expect(possible).toMatchObject({ status: 'Projected', opponent: 'Group B #1' });
    const confirmed = getMyNextMatch({ ...base, draw: { ...draw, fixtures: [{ ...f, ready: true, sides: ['Alpha', 'Bravo'] }] }, sharedMatchId: possible.matchId });
    expect(confirmed).toMatchObject({ status: 'Confirmed', opponent: 'Bravo' });
    const published = { ...bracket, slots: [{ ...bracket.slots[0], matchId: 'published' }] };
    const result = getMyNextMatch({ ...base, finished: true, tournament: { ...tournament, knockoutBracket: published },
      matches: [{ ...semi, id: 'published', status: 'completed', score: { ...semi.score, winnerId: 'b', isComplete: true } }], sharedMatchId: possible.matchId });
    expect(result).toMatchObject({ status: 'Finished', detail: 'Bravo won.', matchId: possible.matchId });
    expect(getMyNextMatch({ ...base, draw: { ...draw, conflict: true } }).status).toBe('Draw under review');
    expect(getMyNextMatch({ ...base, draw: { ...draw, fixtures: [{ ...f, sides: ['Group A #1','Group B #1'] }] } }).status).toBe('Awaiting draw');
  });
  it('does not present a bye, a cancelled game, another category or another pair’s shared fixture as the next match', () => {
    const matches: Match[] = [{ ...semi, isBye: true }, { ...semi, status: 'cancelled' }, { ...semi, tournamentId: 'other' }];
    expect(getMyNextMatch({ ...base, matches }).matchId).toBeUndefined();
    expect(getMyNextMatch({ ...base, matches: [{ ...semi, pair1Id: 'c' }], sharedMatchId: semi.id }).status).toBe('Fixture updated');
  });
  it('uses the court queue position and gives a live match priority even before a court is assigned', () => {
    const court = { id: 'c7', tournamentId: 'mixed', name: 'Court 7', status: 'available' as const, matchesPlayed: 0 };
    const other = { ...semi, id: 'other', pair1Id: 'c', pair2Id: 'd' };
    const board = { courts: [{ court, now: other, queue: [semi] }], waiting: [] };
    expect(getMyNextMatch({ ...base, matches: [semi], board }).detail).toBe('Court 7 · One match ahead');
    const live = { ...semi, id: 'live', status: 'in_progress' as const };
    expect(getMyNextMatch({ ...base, matches: [semi, live], board })).toMatchObject({ status: 'Playing now', matchId: 'live' });
    expect(getMyNextMatch({ ...base, matches: [semi], board, finished: true }).status).toBe('Finished');
  });
});
