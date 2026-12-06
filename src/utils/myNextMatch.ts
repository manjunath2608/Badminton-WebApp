import { isUnplayedEarlyFixture } from './knockoutMaintenance';
import type { Group, KnockoutBracket, Match, Pair, Tournament } from '../types';
import type { CourtBoard } from './courtQueue';
import { bracketPositions, comparePlayingOrder, findTeamOnBoard } from './courtQueue';
import { formatStageName } from './formatters';
import type { DrawFixture } from './liveKnockout';
import { getMatchStageLabel } from './matchStageLabel';
import { findBracketForMatch } from './plateBracket';

interface NextMatchInput {
  pair: Pair;
  tournament: Tournament;
  matches: Match[];
  board?: CourtBoard;
  groups: Group[];
  names: Map<string, string>;
  draw?: { fixtures: DrawFixture[]; conflict: boolean; bracket?: KnockoutBracket; plateBracket?: KnockoutBracket };
  finished: boolean;
  sharedMatchId?: string | null;
}

export interface NextMatchCard {
  status: string;
  opponent?: string;
  round?: string;
  detail: string;
  matchId?: string;
}

function groupLabel(group: Group) {
  return /^[A-Z0-9]$/i.test(group.name) ? 'Group ' + group.name : group.name;
}

export function getMyNextMatch({ pair, tournament, matches, board, groups, names, draw, finished, sharedMatchId }: NextMatchInput): NextMatchCard {
  const owns = (m: Match) => m.tournamentId === pair.tournamentId && !m.isBye && (m.pair1Id === pair.id || m.pair2Id === pair.id);
  const currentFixture = (m: Match) => !draw || !isUnplayedEarlyFixture(m);
  const own = matches.filter(m => owns(m) && currentFixture(m));
  const where = board && findTeamOnBoard(pair.id, board);
  const onBoard = where && where.kind !== 'none' && currentFixture(where.match) ? where.match : undefined;
  const order = comparePlayingOrder(bracketPositions([tournament]));
  const pending = own.filter(m => m.status === 'scheduled').sort(order);
  // A projected bracket and the published bracket can have different database IDs.
  // Round and position identify the same fixture on both sides of that handoff.
  const shareKey = (m: Match) => {
    if (m.stage === 'knockout_round_robin') return 'pool:' + [m.pair1Id, m.pair2Id].sort().map(encodeURIComponent).join(':');
    if (m.stage === 'group') return m.id;
    const plate = m.bracket === 'plate';
    const bracket = plate ? tournament.plateBracket ?? draw?.plateBracket : tournament.knockoutBracket ?? draw?.bracket;
    const slot = bracket?.slots.find(s => s.matchId === m.id);
    return slot ? [plate ? 'plate' : 'main', slot.stage, slot.position].join(':') : m.id;
  };
  const actual = sharedMatchId ? own.find(m => shareKey(m) === sharedMatchId)
    : own.find(m => m.status === 'in_progress') ?? onBoard ?? pending[0];

  if (!sharedMatchId && (finished || pair.withdrawnAt || pair.withdrawn)) {
    return { status: 'Finished', detail: finished ? 'Play in this event is complete.' : 'Your pair has withdrawn.' };
  }
  if (actual) {
    const otherId = actual.pair1Id === pair.id ? actual.pair2Id : actual.pair1Id;
    const slot = findBracketForMatch(tournament, actual.id)?.slot;
    const feeder = actual.pair1Id === pair.id ? slot?.pair2Source : slot?.pair1Source;
    const opponent = names.get(otherId) || (otherId ? 'Opponent name pending' : feeder
      ? `${feeder.result === 'loser' ? 'Loser' : 'Winner'} of ${formatStageName(feeder.stage)} ${feeder.position + 1}`
      : 'Opponent to be decided');
    const group = groups.find(g => actual.groupId === g.id);
    const round = actual.stage === 'group' ? [group ? groupLabel(group) : 'Group stage', actual.round ? 'Round ' + actual.round : ''].filter(Boolean).join(' · ')
      : getMatchStageLabel(actual, tournament);
    const fixture = { opponent, round, matchId: shareKey(actual) };
    if (actual.status === 'completed' || actual.status === 'forfeit') {
      const winner = actual.score.winnerId;
      return { ...fixture, status: 'Finished', detail: winner ? `${names.get(winner) || 'Winner'} won${actual.status === 'forfeit' ? ' by walkover' : ''}.` : 'Match complete.' };
    }
    if (actual.status === 'cancelled') return { ...fixture, status: 'Cancelled', detail: 'This match was cancelled.' };
    if (finished) return { status: 'Finished', detail: 'Play in this event is complete.' };
    const court = board?.courts.find(c => c.now?.id === actual.id || c.queue.some(m => m.id === actual.id));
    if (actual.status === 'in_progress') return { ...fixture, status: 'Playing now', detail: court?.court.name || 'Match in progress' };
    if (!otherId) return { ...fixture, status: 'Awaiting opponent', detail: 'The other side of the draw is still being decided.' };
    const ahead = court ? court.queue.findIndex(m => m.id === actual.id) + Number(!!court.now) : 0;
    const detail = court ? `${court.court.name} · ${ahead === 0 ? 'Up next' : ahead === 1 ? 'One match ahead' : ahead + ' matches ahead'}` : 'Court to be assigned';
    return { ...fixture, status: 'Confirmed', detail };
  }

  const candidates = draw?.fixtures.filter(f => owns(f.match) && f.match.status === 'scheduled'
    && (!sharedMatchId || shareKey(f.match) === sharedMatchId));
  const fixture = candidates?.find(f => f.ready) ?? candidates?.find(f => {
    // An unplayed group can have an alphabetical placeholder at every seed.
    // Only associate a projected slot with a pair once the draw names that pair.
    const side = f.match.pair1Id === pair.id ? 0 : 1;
    return f.sides[side] === pair.teamName || f.sides[side] === pair.teamName + ' (projected)';
  });
  if (fixture && !draw?.conflict && !finished) {
    const opposite = fixture.match.pair1Id === pair.id ? 1 : 0;
    const label = fixture.sides[opposite].replace(/ \(projected\)$/, '');
    const feeder = groups.find(g => g.tournamentId === tournament.id && label === g.name + ' #1');
    const opponent = feeder ? 'Winner of ' + groupLabel(feeder) : label;
    return { status: fixture.ready ? 'Confirmed' : 'Projected', opponent, round: fixture.label, matchId: shareKey(fixture.match),
      detail: fixture.ready ? 'Court to be assigned' : 'Group results can still change this matchup.' };
  }
  if (sharedMatchId) return { status: 'Fixture updated', detail: 'This fixture is no longer listed for this pair.' };
  if (draw?.conflict) return { status: 'Draw under review', detail: 'Waiting for the organizer to confirm the draw.' };
  if (draw) return { status: 'Awaiting draw', detail: 'Your next matchup will appear when the draw identifies your pair.' };
  return { status: 'No fixture yet', detail: 'No upcoming match is scheduled for your pair.' };
}
