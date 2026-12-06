import { isUnplayedEarlyFixture } from './knockoutMaintenance';
import { v5 as uuid } from 'uuid';
import type { BracketSlot, Group, GroupStanding, KnockoutBracket, Match, Pair, Tournament } from '../types';
import { calculateGroupStandings } from './algorithms/standingsCalculator';
import { generateKnockoutRoundRobin } from './algorithms/knockoutRoundRobinGenerator';
import { generateKnockoutStage, getPlateGenerationSettings, getPlateLabel } from './plateBracket';
import { getWithdrawnPairIds, removeWithdrawnFromStandings } from './tournamentEligibility';
import { markWildcardQualification } from './qualification';
import { shouldUseRoundRobinKnockout } from './tournamentFormats';
import { ensureArray } from './firebaseSanitize';
import { formatStageName } from './formatters';

export function hasLiveDraw(t: Tournament, groups: Group[], matches: Match[]) {
  return t.format !== 'round_robin' && t.format !== 'single_elimination'
    && !t.knockoutBracket?.slots?.length && !t.finalPoolMatchIds?.length
    && groups.some(g => g.tournamentId === t.id && g.pairIds?.length >= 2)
    && matches.some(m => m.tournamentId === t.id && m.stage === 'group')
    && !matches.some(m => m.tournamentId === t.id && m.stage !== 'group' && !m.earlyGroupIds);
}

export interface DrawFixture {
  match: Match;
  label: string;
  sides: string[];
  ready: boolean;
  groupIds: string[];
}

const finished = (m: Match) => m.status === 'completed' || m.status === 'forfeit';

export function buildLiveDraw(t: Tournament, allGroups: Group[], allMatches: Match[], allPairs: Pair[]) {
  const groups = allGroups.filter(g => g.tournamentId === t.id);
  const matches = allMatches.filter(m => m.tournamentId === t.id);
  const pairs = allPairs.filter(p => p.tournamentId === t.id);
  const names = new Map(pairs.map(p => [p.id, p.teamName]));
  const withdrawn = getWithdrawnPairIds(pairs);
  pairs.filter(p => p.isActive === false).forEach(p => withdrawn.add(p.id));
  const settings = t.settings;
  const adv = Math.max(groups.length === 1 ? 2 : 1, settings.pairsAdvancingPerGroup || 1);
  const ranked = new Map<string, GroupStanding[]>();
  const sources = new Map<string, { group: Group; rank: number; certain: boolean; qualifies: boolean; played: boolean; remaining: number }>();
  let unresolvedTie = false;
  const completeGroups = new Set<string>();
  const loadedGroups = new Set<string>();
  for (const g of groups) {
    const ids = ensureArray<string>(g.pairIds);
    const games = matches.filter(m => m.stage === 'group' && m.groupId === g.id);
    // Group, fixture and team records may arrive in different sync batches.
    const expected = ensureArray<string>(g.matchIds);
    const allOpponentsScheduled = ids.every((id, i) => ids.slice(i + 1).every(opponent =>
      games.some(m => (m.pair1Id === id && m.pair2Id === opponent) || (m.pair2Id === id && m.pair1Id === opponent))));
    const fullSchedule = ids.length > 0 && ids.every(id => names.has(id)) && games.every(m => m.pair1Id && m.pair2Id)
      && allOpponentsScheduled && expected.every(id => games.some(m => m.id === id));
    if (fullSchedule) loadedGroups.add(g.id);
    const remaining = new Map(ids.map(id => [id, games.filter(m => !finished(m) && (m.pair1Id === id || m.pair2Id === id)).length]));
    const done = fullSchedule && games.every(m => finished(m) && m.pair1Id && m.pair2Id);
    if (done) completeGroups.add(g.id);
    const rows = removeWithdrawnFromStandings(calculateGroupStandings(ids, games, names, adv), withdrawn, adv);
    if (done && rows.some(row => row.tieUnresolved)) unresolvedTie = true;
    ranked.set(g.name, rows);
    rows.forEach((row, i) => {
      // A strict lead on wins cannot be overturned by a head-to-head or points tiebreak.
      const left = remaining.get(row.pairId) ?? 0;
      const clinched = fullSchedule && rows.every((other, j) => j === i || (j < i
        ? other.wins > row.wins + left
        : row.wins > other.wins + (remaining.get(other.pairId) ?? 0)));
      const potentialRivals = rows.filter(other => other !== row && other.wins + (remaining.get(other.pairId) ?? 0) >= row.wins);
      const qualifies = fullSchedule && (potentialRivals.length < adv || (done && !row.tieUnresolved && row.rank <= adv));
      sources.set(row.pairId, { group: g, rank: row.rank, qualifies, certain: !row.tieUnresolved && (done || clinched), played: row.played > 0, remaining: left });
    });
  }
  const groupNames = [...ranked.keys()].sort();
  const groupIds = new Set(groups.map(g => g.id));
  const groupsLoaded = matches.filter(m => m.stage === 'group').every(m => m.groupId && groupIds.has(m.groupId));
  const allDone = groupsLoaded && groups.length > 0 && groups.every(g => completeGroups.has(g.id));
  const seedingFinal = allDone && !unresolvedTie;
  const pool = shouldUseRoundRobinKnockout(t.format, settings.knockoutFormat, t.numberOfCourts, groups.length, adv,
    matches.some(m => m.stage === 'knockout_round_robin' && !isUnplayedEarlyFixture(m)));
  const directField = [...ranked.values()].reduce((sum, rows) => sum + Math.min(rows.length, adv), 0);
  const usesWildcards = !!settings.wildcardAdvancers || (settings.qualifiedTeamsCount || 0) > directField;
  const performanceSeedsSettled = loadedGroups.size === groups.length && !usesWildcards
    && [...sources.values()].filter(s => s.rank <= adv).every(s => s.certain && s.remaining === 0);
  const fixedCrossovers = loadedGroups.size === groups.length && groups.length === 4 && (adv === 1 || adv === 2)
    && groups.every(g => (ranked.get(g.name)?.length || 0) >= adv)
    && !settings.wildcardAdvancers && (settings.qualifiedTeamsCount || 0) <= groups.length * adv;
  const early = new Map(matches.filter(m => m.earlyGroupIds && !isUnplayedEarlyFixture(m)).map(m => [m.id, m]));
  const fixtures: DrawFixture[] = [];
  let conflict = false;
  const stableId = (...parts: (number | string)[]) => uuid(JSON.stringify([t.id, ...parts]), uuid.URL);

  function append(template: Match, label: string, sides: string[], ready: boolean, groupIds: string[]) {
    ready = ready && groupsLoaded;
    const stored = early.get(template.id);
    if (stored && (stored.pair1Id !== template.pair1Id || stored.pair2Id !== template.pair2Id || !ready)) conflict = true;
    const match = stored ?? template;
    const displaySides = stored ? [stored.pair1Id, stored.pair2Id].map(id => names.get(id) || id) : sides;
    const fixture = { match, label, sides: displaySides, ready, groupIds: [...new Set(groupIds)] };
    fixtures.push(fixture);
    return fixture;
  }
  function seed(id: string, fixed: boolean, poolSeat = false) {
    const s = sources.get(id);
    const certain = !!s && fixed && (poolSeat ? s.qualifies : s.certain);
    const seedLabel = s ? `${s.group.name} #${s.rank}` : 'To be decided';
    const name = names.get(id);
    const label = name && (certain || seedingFinal) ? name : name && s?.played ? `${name} (projected)` : seedLabel;
    return { label, certain, groups: s ? [s.group.id] : [] };
  }

  let bracket: KnockoutBracket | undefined;
  let plateBracket: KnockoutBracket | undefined;
  if (pool) {
    const qualified = markWildcardQualification(ranked, groupNames, adv, settings);
    for (const game of generateKnockoutRoundRobin(t.id, qualified, groupNames)) {
      // The same two finalists can exchange group ranks. Keep the score columns stable.
      [game.pair1Id, game.pair2Id] = [game.pair1Id, game.pair2Id].sort();
      game.id = stableId('pool', game.pair1Id, game.pair2Id);
      const sides = [game.pair1Id, game.pair2Id].map(id => seed(id, true, true));
      append(game, 'Final pool', sides.map(s => s.label), seedingFinal || sides.every(s => s.certain), sides.flatMap(s => s.groups));
    }
  } else {
    const stage = generateKnockoutStage(t.id, ranked, groupNames, settings.thirdPlacePlayoff ?? true, adv, {
      ...settings, plate: getPlateGenerationSettings(t),
    });
    bracket = stage.bracket;
    plateBracket = stage.plateBracket;
    const byId = new Map(stage.allMatches.map(m => [m.id, m]));
    for (const [kind, board] of [['main', bracket], ['plate', plateBracket]] as const) {
      if (!board) continue;
      board.id = stableId(kind);
      const playedSlots = new Map<string, DrawFixture>();
      for (const slot of board.slots) {
        const game = byId.get(slot.matchId!)!;
        game.id = stableId(kind, slot.stage, slot.position);
        slot.matchId = game.id;
        slot.id = stableId('slot', kind, slot.stage, slot.position);
        const title = (kind === 'plate' ? getPlateLabel(t) + ' · ' : '') + formatStageName(slot.stage) + ' ' + (slot.position + 1);
        function side(source: BracketSlot['pair1Source'], key: 'pair1Id' | 'pair2Id') {
          if (!source) return seed(game[key], kind === 'main' && (fixedCrossovers || performanceSeedsSettled || (groups.length === 1 && !usesWildcards)));
          const origin = playedSlots.get(source.stage + source.position);
          const prior = origin?.match;
          const winner = prior && finished(prior) && (origin.ready || (prior.isBye && allDone)) ? prior.score.winnerId : undefined;
          if (!winner || !prior) return { label: (source.result === 'loser' ? 'Loser' : 'Winner') + ' of ' + formatStageName(source.stage) + ' ' + (source.position + 1), certain: false, groups: [] };
          const id = source.result === 'winner' ? winner : prior.pair1Id === winner ? prior.pair2Id : prior.pair1Id;
          game[key] = id;
          slot[key] = id;
          return { label: names.get(id) || id, certain: true, groups: origin.groupIds };
        }
        const sides = [side(slot.pair1Source, 'pair1Id'), side(slot.pair2Source, 'pair2Id')];
        const ready = !!(game.pair1Id && game.pair2Id) && (seedingFinal || sides.every(s => s.certain));
        const dependencies = !fixedCrossovers && performanceSeedsSettled ? groups.map(g => g.id) : sides.flatMap(s => s.groups);
        const fixture = append(game, title, sides.map(s => s.label), ready, dependencies);
        if (finished(fixture.match)) slot.winnerId = fixture.match.score.winnerId;
        playedSlots.set(slot.stage + slot.position, fixture);
      }
    }
  }
  if ([...early.keys()].some(id => !fixtures.some(f => f.match.id === id))) conflict = true;
  return { fixtures, bracket, plateBracket, allDone, unresolvedTie, conflict };
}
