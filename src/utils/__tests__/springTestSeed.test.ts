import { beforeEach, describe, expect, it } from 'vitest';
import { seedSpringTestTournaments, SPRING_AGENT_TEST_NAME, SPRING_TEST_NAME } from '../springTestSeed';
import { useTournamentStore } from '../../stores/tournamentStore';
import { usePairStore } from '../../stores/pairStore';
import { useMatchStore } from '../../stores/matchStore';
import { useGroupStore } from '../../stores/groupStore';
import { useCourtStore } from '../../stores/courtStore';
import { getTournamentPlacementSummary } from '../tournamentPlacements';
import { reconcileChildTournaments } from '../tournamentActions';

function resetStores() {
  useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
  usePairStore.setState({ pairs: {} });
  useMatchStore.setState({ matches: {} });
  useGroupStore.setState({ groups: {} });
  useCourtStore.setState({ courts: {} });
}

function parentByName(name: string) {
  return Object.values(useTournamentStore.getState().tournaments)
    .find((t) => !t.parentTournamentId && t.name === name)!;
}

describe('seedSpringTestTournaments', () => {
  beforeEach(resetStores);

  it('creates Spring Test with 15 Men + 15 Mixed dummy teams in registration', () => {
    const result = seedSpringTestTournaments();
    expect(result.created).toContain(SPRING_TEST_NAME);

    const parent = parentByName(SPRING_TEST_NAME);
    const children = useTournamentStore.getState().getChildTournaments(parent.id);
    expect(children.map((c) => c.categoryLabel).sort()).toEqual(["Men's Doubles", 'Mixed Doubles']);
    for (const child of children) {
      const pairs = usePairStore.getState().getPairsByTournament(child.id);
      expect(pairs).toHaveLength(15);
      expect(pairs.every((p) => p.teamName.startsWith('Dummy'))).toBe(true);
      expect(child.status).toBe('registration');
    }
  });

  it('runs Spring agent test to a champion in each of the three categories', () => {
    const result = seedSpringTestTournaments();
    expect(result.created).toContain(SPRING_AGENT_TEST_NAME);
    expect(Object.keys(result.winners).sort()).toEqual([
      "Men's Doubles Beginner",
      "Men's Doubles Intermediate",
      'Mixed Doubles',
    ]);

    const parent = parentByName(SPRING_AGENT_TEST_NAME);
    const children = useTournamentStore.getState().getChildTournaments(parent.id);
    expect(children).toHaveLength(3);

    for (const child of children) {
      expect(child.status).toBe('completed');
      const pairs = usePairStore.getState().getPairsByTournament(child.id);
      expect(pairs).toHaveLength(16);

      const matches = useMatchStore.getState().getMatchesByTournament(child.id);
      // 4 groups × 6 round-robin + QF 4 + SF 2 + third place + final
      expect(matches).toHaveLength(32);
      expect(matches.every((m) => m.status === 'completed' && m.score.isComplete && m.score.winnerId)).toBe(true);
      expect(matches.filter((m) => m.stage === 'group')).toHaveLength(24);

      const final = matches.find((m) => m.stage === 'final')!;
      const championName = pairs.find((p) => p.id === final.score.winnerId)?.teamName;
      expect(championName).toBeTruthy();
      expect(result.winners[child.categoryLabel!]).toContain(championName!);

      const placements = getTournamentPlacementSummary(
        child, matches, new Map(pairs.map((p) => [p.id, p.teamName])),
      );
      expect(placements.complete).toBe(true);
      expect(placements.placements.map((p) => p.place)).toEqual([1, 2, 3]);
      expect(placements.placements[0].pairId).toBe(final.score.winnerId);
    }
  });

  it('is idempotent: a second run creates nothing new', () => {
    seedSpringTestTournaments();
    const counts = () => ({
      tournaments: Object.keys(useTournamentStore.getState().tournaments).length,
      pairs: Object.keys(usePairStore.getState().pairs).length,
      matches: Object.keys(useMatchStore.getState().matches).length,
    });
    const before = counts();
    const second = seedSpringTestTournaments();
    expect(second.created).toEqual([]);
    expect(second.toppedUp).toEqual({ "Men's Doubles": 0, 'Mixed Doubles': 0 });
    expect(second.skipped.sort()).toEqual([SPRING_AGENT_TEST_NAME, SPRING_TEST_NAME].sort());
    expect(counts()).toEqual(before);
  });

  function createExistingSpringTest(categoryNames: string[]) {
    const store = useTournamentStore.getState();
    const parentId = store.createTournament({
      name: SPRING_TEST_NAME,
      date: '2027-02-20',
      venue: 'sollentuna',
      numberOfCourts: 6,
      settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', allowMatchDraws: false, pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true },
      tournamentType: 'partner_of_choice',
      eventMode: 'tourny_style',
      format: 'pool_to_bracket',
    });
    reconcileChildTournaments(parentId, categoryNames.map((name, i) => ({
      id: `cat_existing_${i}`, name, isActive: true, format: 'pool_to_bracket' as const,
    })));
    store.setTournamentStatus(parentId, 'registration');
    return parentId;
  }

  it('tops up an existing Spring Test to 15 dummy teams per category, preserving the real team', () => {
    const parentId = createExistingSpringTest(["Men's Doubles", 'Mixed Doubles']);
    const children = useTournamentStore.getState().getChildTournaments(parentId);
    const mens = children.find((c) => c.categoryLabel === "Men's Doubles")!;
    const realId = usePairStore.getState().addPair({
      teamName: 'Abhinav / Pavan',
      player1: { name: 'Abhinav' },
      player2: { name: 'Pavan' },
      tournamentId: mens.id,
    });
    usePairStore.getState().setSeeding(realId, 1);

    const result = seedSpringTestTournaments();
    expect(result.created).toEqual([SPRING_AGENT_TEST_NAME]);
    expect(result.toppedUp).toEqual({ "Men's Doubles": 15, 'Mixed Doubles': 15 });

    // Parent settings/status untouched, real team preserved and not counted as dummy.
    const parent = parentByName(SPRING_TEST_NAME);
    expect(parent.id).toBe(parentId);
    expect(parent.date).toBe('2027-02-20');
    expect(parent.venue).toBe('sollentuna');
    expect(parent.status).toBe('registration');
    for (const child of useTournamentStore.getState().getChildTournaments(parentId)) {
      const pairs = usePairStore.getState().getPairsByTournament(child.id);
      expect(pairs.filter((p) => p.teamName.startsWith('Dummy'))).toHaveLength(15);
      const seeds = pairs.map((p) => p.seeding);
      expect(new Set(seeds).size).toBe(seeds.length);
    }
    const mensPairs = usePairStore.getState().getPairsByTournament(mens.id);
    expect(mensPairs).toHaveLength(16);
    expect(mensPairs.find((p) => p.id === realId)?.seeding).toBe(1);

    // Second tap adds nothing.
    const second = seedSpringTestTournaments();
    expect(second.created).toEqual([]);
    expect(second.toppedUp).toEqual({ "Men's Doubles": 0, 'Mixed Doubles': 0 });
    expect(usePairStore.getState().getPairsByTournament(mens.id)).toHaveLength(16);
  });

  it('creates a missing category when topping up, keeping existing categories', () => {
    const parentId = createExistingSpringTest(["Men's Doubles"]);
    const result = seedSpringTestTournaments();
    expect(result.toppedUp).toEqual({ "Men's Doubles": 15, 'Mixed Doubles': 15 });
    const children = useTournamentStore.getState().getChildTournaments(parentId);
    expect(children.map((c) => c.categoryLabel).sort()).toEqual(["Men's Doubles", 'Mixed Doubles']);
    for (const child of children) {
      expect(usePairStore.getState().getPairsByTournament(child.id)).toHaveLength(15);
    }
  });
});
