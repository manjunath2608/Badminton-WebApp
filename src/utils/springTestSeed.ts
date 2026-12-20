import { useTournamentStore } from '../stores/tournamentStore';
import { usePairStore } from '../stores/pairStore';
import { useMatchStore } from '../stores/matchStore';
import { useGroupStore } from '../stores/groupStore';
import { useCourtStore } from '../stores/courtStore';
import { reconcileChildTournaments } from './tournamentActions';
import { distributeIntoGroups, generateRoundRobinMatches } from './algorithms/roundRobinGenerator';
import { calculateGroupStandings } from './algorithms/standingsCalculator';
import { advanceWinner } from './algorithms/bracketGenerator';
import { generateKnockoutStage } from './plateBracket';
import { calculateMatchScore, getKnockoutScoringSettings } from './scoring/badmintonRules';
import type { CategoryConfig, Match, SetScore, SkillLevel, TournamentSettings } from '../types';

/**
 * Owner-requested dummy tournaments (2026-12-20):
 * - "Spring Test": 15 dummy teams in Men's Doubles + 15 in Mixed Doubles, left in registration.
 * - "Spring agent test": fully played pool→bracket event; winners decided in
 *   Men's Doubles Beginner, Men's Doubles Intermediate and Mixed Doubles.
 * Everything is created through the normal stores/engines, so it syncs like real data and
 * can be deleted from the tournament list like any other tournament. Idempotent by name:
 * "Spring agent test" is left untouched if it exists; an existing "Spring Test" is topped
 * up to 15 dummy teams per category (real teams preserved, never counted or duplicated).
 */

export const SPRING_TEST_NAME = 'Spring Test';
export const SPRING_AGENT_TEST_NAME = 'Spring agent test';

const SETTINGS: TournamentSettings = {
  pointsPerSet: 15,
  numberOfSets: 3,
  deuceRule: 'no_deuce',
  allowMatchDraws: false,
  pairsAdvancingPerGroup: 2,
  thirdPlacePlayoff: true,
  numberOfGroups: 4,
  knockoutFormat: 'bracket',
  knockoutSettings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce', plateEnabled: false },
};

const COURT_COUNT = 6;
const COURT_NAMES = Array.from({ length: COURT_COUNT }, (_, i) => `Court ${i + 1}`);

interface CategorySpec {
  name: string;
  skillTier?: CategoryConfig['skillTier'];
  skillLevel: SkillLevel;
  teamPrefix: string;
  teamCount: number;
}

export interface SpringSeedResult {
  created: string[];
  skipped: string[];
  /** Dummy teams added to an existing Spring Test, by category label. */
  toppedUp: Record<string, number>;
  /** Category label → champion team name + final score, for Spring agent test. */
  winners: Record<string, string>;
}

const SPRING_TEST_SPECS: CategorySpec[] = [
  { name: "Men's Doubles", skillLevel: 'intermediate', teamPrefix: 'Dummy Men', teamCount: 15 },
  { name: 'Mixed Doubles', skillLevel: 'intermediate', teamPrefix: 'Dummy Mixed', teamCount: 15 },
];

function categoryConfig(spec: CategorySpec, index: number): CategoryConfig {
  return {
    id: `cat_spring_${index}_${spec.name.toLowerCase().replace(/[^a-z]+/g, '_')}`,
    name: spec.name,
    ...(spec.skillTier ? { skillTier: spec.skillTier } : {}),
    isActive: true,
    format: 'pool_to_bracket',
    numberOfCourts: COURT_COUNT,
    courtNames: COURT_NAMES,
    settings: { ...SETTINGS },
  };
}

function createEvent(name: string, specs: CategorySpec[]): Map<string, string> {
  const store = useTournamentStore.getState();
  const parentId = store.createTournament({
    name,
    date: '2027-03-20',
    startsAt: '2027-03-20T09:00:00',
    endsAt: '2027-03-20T17:00:00',
    venue: 'Test venue (dummy data)',
    numberOfCourts: COURT_COUNT,
    settings: { ...SETTINGS },
    tournamentType: 'partner_of_choice',
    eventMode: 'tourny_style',
    format: 'pool_to_bracket',
  });
  useCourtStore.getState().createCourts(parentId, COURT_COUNT, COURT_NAMES);
  reconcileChildTournaments(parentId, specs.map(categoryConfig), COURT_NAMES);
  store.setTournamentStatus(parentId, 'registration');

  const childByCategory = new Map<string, string>();
  for (const child of store.getChildTournaments(parentId)) {
    if (child.categoryLabel) childByCategory.set(child.categoryLabel, child.id);
  }
  return childByCategory;
}

/**
 * Add the dummy teams from `spec` that are not already in this category, by team
 * name ("Dummy Men 01" … "Dummy Men 15"). Existing real teams are untouched and
 * do not count toward the dummy total; seeding continues after the highest
 * existing seed so it never collides with a real team's seed.
 * Returns the ids of the teams actually added.
 */
function addDummyTeams(childId: string, spec: CategorySpec): string[] {
  const pairStore = usePairStore.getState();
  const existing = pairStore.getPairsByTournament(childId);
  const existingNames = new Set(existing.map((p) => p.teamName));
  let nextSeed = Math.max(0, ...existing.map((p) => p.seeding ?? 0)) + 1;
  const ids: string[] = [];
  for (let i = 1; i <= spec.teamCount; i++) {
    const nn = String(i).padStart(2, '0');
    const teamName = `${spec.teamPrefix} ${nn}`;
    if (existingNames.has(teamName)) continue;
    const id = pairStore.addPair({
      teamName,
      player1: { name: `Dummy ${spec.teamPrefix} ${nn} A` },
      player2: { name: `Dummy ${spec.teamPrefix} ${nn} B` },
      tournamentId: childId,
      skillLevel: spec.skillLevel,
      paymentStatus: 'paid',
      paymentConfirmed: true,
    });
    pairStore.setSeeding(id, nextSeed++);
    pairStore.setPairCheckIn(id, true);
    ids.push(id);
  }
  return ids;
}

function normalizeLabel(label: string | undefined): string {
  return (label ?? '').toLowerCase().replace(/[’‘]/g, "'").trim();
}

/** Find the existing child category for a spec, preferring an exact label match. */
function findCategoryChild(parentId: string, spec: CategorySpec) {
  const children = useTournamentStore.getState().getChildTournaments(parentId);
  const target = normalizeLabel(spec.name);
  const exact = children.find((c) => normalizeLabel(c.categoryLabel) === target);
  if (exact) return exact;
  // Fall back to a close label (e.g. "Men's" / "Mixed") but never cross Men's/Mixed.
  return children.find((c) => {
    const label = normalizeLabel(c.categoryLabel);
    return spec.name === 'Mixed Doubles'
      ? label.includes('mixed')
      : label.includes('men') && !label.includes('mixed') && !label.includes('women');
  });
}

/**
 * Top up an existing Spring Test to 15 dummy teams in Men's + Mixed, preserving
 * its date/venue/status, categories and real teams. A missing category is added
 * alongside the existing ones via reconcile (existing category configs are passed
 * through unchanged, so their children and teams survive).
 */
function topUpSpringTest(parentId: string): Record<string, number> {
  const added: Record<string, number> = {};
  const missingSpecs = SPRING_TEST_SPECS.filter((spec) => !findCategoryChild(parentId, spec));
  if (missingSpecs.length > 0) {
    const store = useTournamentStore.getState();
    const parent = store.getTournament(parentId)!;
    const existingConfigs: CategoryConfig[] = parent.tournyStyleCategories?.length
      ? parent.tournyStyleCategories
      : store.getChildTournaments(parentId).map((child, i) => ({
          id: child.categoryId ?? `cat_existing_${i}`,
          name: child.categoryLabel,
          isActive: true,
          format: child.format,
          numberOfCourts: child.numberOfCourts,
        }));
    const courtNames = useCourtStore.getState().getCourtsByTournament(parentId).map((c) => c.name);
    reconcileChildTournaments(
      parentId,
      [...existingConfigs, ...missingSpecs.map((spec, i) => categoryConfig(spec, existingConfigs.length + i))],
      courtNames.length ? courtNames : undefined,
    );
  }
  for (const spec of SPRING_TEST_SPECS) {
    const child = findCategoryChild(parentId, spec);
    if (child) added[spec.name] = addDummyTeams(child.id, spec).length;
  }
  return added;
}

/** Deterministic pseudo-random in [0,1) from a string, so scores look varied but reproducible. */
function hash01(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/**
 * Score a match: the stronger seed (lower number) usually wins; close seeds sometimes
 * upset, and about a third of matches go to a deciding set. Scores respect no-deuce
 * targets (15 in groups, 21 in knockout).
 */
function playMatch(match: Match, seedOf: Map<string, number>, target: number): Match {
  const s1 = seedOf.get(match.pair1Id) ?? 99;
  const s2 = seedOf.get(match.pair2Id) ?? 99;
  const favouriteIsPair1 = s1 <= s2;
  const gap = Math.abs(s1 - s2);
  const upsetChance = Math.max(0.05, 0.38 - gap * 0.05);
  const pair1Wins = hash01(match.id) >= upsetChance ? favouriteIsPair1 : !favouriteIsPair1;
  const threeSets = hash01(`${match.id}-sets`) < 0.34;

  const loserPoints = (salt: string) => Math.floor(hash01(`${match.id}-${salt}`) * (target - 6)) + 4;
  const setFor = (winnerIsPair1: boolean, salt: string): SetScore => {
    const lp = loserPoints(salt);
    return winnerIsPair1
      ? { pair1Points: target, pair2Points: lp, isComplete: true }
      : { pair1Points: lp, pair2Points: target, isComplete: true };
  };
  const sets = threeSets
    ? [setFor(pair1Wins, 'a'), setFor(!pair1Wins, 'b'), setFor(pair1Wins, 'c')]
    : [setFor(pair1Wins, 'a'), setFor(pair1Wins, 'b')];

  const settings = target === SETTINGS.pointsPerSet ? SETTINGS : getKnockoutScoringSettings(SETTINGS);
  return {
    ...match,
    status: 'completed',
    startedAt: match.createdAt,
    completedAt: new Date().toISOString(),
    score: calculateMatchScore(sets, match.pair1Id, match.pair2Id, settings),
  };
}

function scoreText(match: Match): string {
  return match.score.sets.map((s) => `${s.pair1Points}-${s.pair2Points}`).join(', ');
}

/** Run one category start to finish: groups → all group scores → bracket → all knockout scores. */
function runCategory(childId: string, pairIds: string[]): { champion: string; finalScore: string } {
  const seedOf = new Map(pairIds.map((id, i) => [id, i + 1]));
  const pairNames = new Map(
    pairIds.map((id) => [id, usePairStore.getState().getPair(id)?.teamName ?? id]),
  );
  const courts = useCourtStore.getState().getCourtsByTournament(childId);

  // Groups: 16 teams → 4 groups of 4, snake distribution by seed.
  const distribution = distributeIntoGroups(pairIds, SETTINGS.numberOfGroups ?? 4);
  const groups = useGroupStore.getState().createGroups(childId, distribution);
  const groupMatches = groups.flatMap((g, gi) =>
    generateRoundRobinMatches(childId, g.id, g.pairIds).map((m) => ({
      ...m,
      courtId: courts[gi % courts.length]?.id,
    })),
  ).map((m) => playMatch(m, seedOf, SETTINGS.pointsPerSet));
  useMatchStore.getState().addMatches(groupMatches);
  useGroupStore.getState().addGroups(groups.map((g, gi) => ({
    ...g,
    courtId: courts[gi % courts.length]?.id,
    matchIds: groupMatches.filter((m) => m.groupId === g.id).map((m) => m.id),
  })));

  // Knockout from standings (top 2 per group → quarter-finals).
  const standingsByGroup = new Map(groups.map((g) => [
    g.name,
    calculateGroupStandings(
      g.pairIds,
      groupMatches.filter((m) => m.groupId === g.id),
      pairNames,
      SETTINGS.pairsAdvancingPerGroup,
    ),
  ]));
  const groupNames = groups.map((g) => g.name).sort();
  const { bracket, allMatches } = generateKnockoutStage(
    childId, standingsByGroup, groupNames, true, SETTINGS.pairsAdvancingPerGroup, {},
  );

  // Play rounds in stage order, advancing winners (and semi-final losers to third place).
  let currentBracket = bracket;
  let knockoutMatches = allMatches;
  const stageOrder: Match['stage'][] = ['quarterfinal', 'semifinal', 'third_place', 'final'];
  for (const stage of stageOrder) {
    for (const slot of currentBracket.slots.filter((s) => s.stage === stage)) {
      const match = knockoutMatches.find((m) => m.id === slot.matchId);
      if (!match || match.status === 'completed' || !match.pair1Id || !match.pair2Id) continue;
      const played = playMatch(match, seedOf, SETTINGS.knockoutSettings?.pointsPerSet ?? 21);
      knockoutMatches = knockoutMatches.map((m) => (m.id === played.id ? played : m));
      const winnerId = played.score.winnerId!;
      const loserId = winnerId === played.pair1Id ? played.pair2Id : played.pair1Id;
      const advanced = advanceWinner(currentBracket, played.id, winnerId, loserId, knockoutMatches);
      currentBracket = advanced.updatedBracket;
      knockoutMatches = advanced.updatedMatches;
    }
  }

  useMatchStore.getState().addMatches(knockoutMatches);
  const store = useTournamentStore.getState();
  store.updateTournament(childId, { knockoutBracket: currentBracket });
  store.setTournamentStatus(childId, 'completed');

  const final = knockoutMatches.find((m) => m.stage === 'final')!;
  const champion = pairNames.get(final.score.winnerId ?? '') ?? 'Unknown';
  return { champion, finalScore: scoreText(final) };
}

export function seedSpringTestTournaments(): SpringSeedResult {
  const result: SpringSeedResult = { created: [], skipped: [], toppedUp: {}, winners: {} };
  const parents = Object.values(useTournamentStore.getState().tournaments)
    .filter((t) => !t.parentTournamentId);
  const existingNames = new Set(parents.map((t) => t.name));

  // 1) Spring Test — 15 Men's + 15 Mixed dummy teams, left in registration.
  //    An existing Spring Test (with real teams) is topped up, not skipped.
  const existingSpringTest = parents.find((t) => t.name === SPRING_TEST_NAME);
  if (existingSpringTest) {
    result.toppedUp = topUpSpringTest(existingSpringTest.id);
    if (Object.values(result.toppedUp).every((n) => n === 0)) {
      result.skipped.push(SPRING_TEST_NAME);
    }
  } else {
    const children = createEvent(SPRING_TEST_NAME, SPRING_TEST_SPECS);
    for (const spec of SPRING_TEST_SPECS) {
      const childId = children.get(spec.name);
      if (childId) addDummyTeams(childId, spec);
    }
    result.created.push(SPRING_TEST_NAME);
  }

  // 2) Spring agent test — 16 teams per category, played to a champion in each.
  if (existingNames.has(SPRING_AGENT_TEST_NAME)) {
    result.skipped.push(SPRING_AGENT_TEST_NAME);
  } else {
    const specs: CategorySpec[] = [
      { name: "Men's Doubles Beginner", skillTier: 'starter', skillLevel: 'beginner', teamPrefix: 'Agent Beginner', teamCount: 16 },
      { name: "Men's Doubles Intermediate", skillTier: 'intermediate', skillLevel: 'intermediate', teamPrefix: 'Agent Intermediate', teamCount: 16 },
      { name: 'Mixed Doubles', skillLevel: 'intermediate', teamPrefix: 'Agent Mixed', teamCount: 16 },
    ];
    const children = createEvent(SPRING_AGENT_TEST_NAME, specs);
    for (const spec of specs) {
      const childId = children.get(spec.name);
      if (!childId) continue;
      const pairIds = addDummyTeams(childId, spec);
      const { champion, finalScore } = runCategory(childId, pairIds);
      result.winners[spec.name] = `${champion} (${finalScore})`;
    }
    result.created.push(SPRING_AGENT_TEST_NAME);
  }

  return result;
}
