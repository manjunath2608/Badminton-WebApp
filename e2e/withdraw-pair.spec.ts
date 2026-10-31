import { expect, test, type Page } from '@playwright/test';

/**
 * Mixed Doubles on the day: 9 teams in groups A-C (3 each) on Courts 7-9, lower tier for the
 * 3rd-placed teams. One team (C3) is withdrawn from the Teams section before play starts. Checks the
 * withdrawal touches only that team and its own matches, then plays the groups out and generates the
 * knockout to see where the withdrawn team ends up (nowhere).
 */

const now = '2026-10-31T08:00:00.000Z';
const empty = { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false };
const MIXED = 't-mixed';
const MEN = 't-men';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Rec = Record<string, any>;


const pair = (id: string, tid: string) => ({
  id, teamName: id.toUpperCase(), tournamentId: tid, isActive: true, checkedIn: true, createdAt: now,
  player1: { id: `${id}-1`, name: `${id} One` }, player2: { id: `${id}-2`, name: `${id} Two` },
});

function buildSeed() {
  const pairs: Record<string, unknown> = {};
  const groups: Record<string, unknown> = {};
  const matches: Record<string, unknown> = {};
  const courts: Record<string, unknown> = {};
  const addGroup = (tid: string, name: string, courtNo: number) => {
    const ids = [1, 2, 3].map((n) => `${tid === MIXED ? 'm' : 'x'}${name.toLowerCase()}${n}`);
    ids.forEach((id) => { pairs[id] = pair(id, tid); });
    const courtId = `${tid}-c${courtNo}`;
    courts[courtId] = { id: courtId, tournamentId: tid, name: `Court ${courtNo}`, status: 'available', matchesPlayed: 0 };
    const gid = `${tid}-g${name}`;
    const matchIds: string[] = [];
    [[0, 1], [0, 2], [1, 2]].forEach(([a, b], i) => {
      const id = `${tid}-${name}${i + 1}`;
      matchIds.push(id);
      matches[id] = { id, tournamentId: tid, pair1Id: ids[a], pair2Id: ids[b], score: empty, status: 'scheduled', stage: 'group', groupId: gid, courtId, round: i + 1, createdAt: now };
    });
    groups[gid] = { id: gid, tournamentId: tid, name, pairIds: ids, matchIds, courtId, createdAt: now };
  };
  addGroup(MIXED, 'A', 7); addGroup(MIXED, 'B', 8); addGroup(MIXED, 'C', 9);
  addGroup(MEN, 'A', 1);

  const settings = {
    pointsPerSet: 15, numberOfSets: 3, deuceRule: 'no_deuce', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: false,
    numberOfGroups: 3, knockoutFormat: 'bracket',
    knockoutSettings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce', plateEnabled: true, plateLabel: 'Bottom Tier', plateMaxRank: 4, plateWinnerTakesThird: true },
  };
  const tournament = (id: string, name: string, courtCount: number) => ({
    id, name, date: '2026-10-31', startsAt: '2026-10-31T10:00:00', endsAt: '2026-10-31T14:00:00', venue: 'Kista',
    numberOfCourts: courtCount, status: 'group_stage', eventMode: 'shuttle_smashers', format: 'pool_to_bracket',
    settings, createdAt: now, updatedAt: now,
  });
  return {
    tournaments: { [MIXED]: tournament(MIXED, 'Mixed Doubles', 3), [MEN]: tournament(MEN, 'Men Doubles', 1) },
    pairs, groups, matches, courts,
  };
}

async function seedOnce(page: Page) {
  await page.addInitScript((payload) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    Object.keys(localStorage).filter((k) => k.startsWith('badminton-')).forEach((k) => localStorage.removeItem(k));
    const wrap = (state: unknown) => JSON.stringify({ state, version: 0 });
    localStorage.setItem('badminton-tournaments', wrap({ tournaments: payload.tournaments, activeTournamentId: 't-mixed' }));
    localStorage.setItem('badminton-pairs', wrap({ pairs: payload.pairs }));
    localStorage.setItem('badminton-matches', wrap({ matches: payload.matches }));
    localStorage.setItem('badminton-groups', wrap({ groups: payload.groups }));
    localStorage.setItem('badminton-courts', wrap({ courts: payload.courts }));
    localStorage.setItem('badminton-score-history', wrap({ events: {} }));
    localStorage.setItem('badminton-announcements', wrap({ announcements: {} }));
  }, buildSeed());
}

const read = (page: Page, key: string, field: string) => page.evaluate(([k, f]) => {
  const raw = localStorage.getItem(k);
  return raw ? JSON.parse(raw).state[f] : undefined;
}, [key, field]);

test('withdrawing one Mixed team touches only that team and its own matches', async ({ page }) => {
  await seedOnce(page);
  const before = {
    pairs: await (async () => buildSeed().pairs)() as Record<string, Rec>,
    matches: buildSeed().matches as Record<string, Rec>,
    groups: buildSeed().groups as Record<string, Rec>,
    courts: buildSeed().courts as Record<string, Rec>,
    tournaments: buildSeed().tournaments as Record<string, Rec>,
  };

  await page.goto(`/#/tournament/${MIXED}/registration`);
  await page.getByRole('button', { name: 'Withdraw pair MC3' }).click();
  await page.getByRole('button', { name: 'Confirm Withdrawal' }).click();
  await expect(page.getByText('Withdrawn').first()).toBeVisible();

  const pairs = await read(page, 'badminton-pairs', 'pairs');
  const matches = await read(page, 'badminton-matches', 'matches');
  const groups = await read(page, 'badminton-groups', 'groups');
  const courts = await read(page, 'badminton-courts', 'courts');
  const tournaments = await read(page, 'badminton-tournaments', 'tournaments');

  // 1. Only MC3 changed among pairs, and it is marked withdrawn (not deleted, not moved).
  expect(pairs.mc3.withdrawnAt).toBeTruthy();
  expect(pairs.mc3.tournamentId).toBe(MIXED);
  Object.keys(before.pairs).filter((id) => id !== 'mc3').forEach((id) => {
    expect(pairs[id], `pair ${id}`).toEqual(before.pairs[id]);
  });

  // 2. Only the two matches MC3 was in changed; they went to the opponents as forfeits, on the same court.
  const touched = Object.values(matches as Record<string, Rec>).filter((m) => JSON.stringify(m) !== JSON.stringify(before.matches[m.id]));
  expect(touched.map((m) => m.id).sort()).toEqual([`${MIXED}-C2`, `${MIXED}-C3`]);
  touched.forEach((m) => {
    expect(m.status).toBe('forfeit');
    expect(m.winnerId ?? m.score.winnerId).not.toBe('mc3');
    expect(m.courtId).toBe(`${MIXED}-c9`);
  });
  expect(Object.keys(matches)).toHaveLength(Object.keys(before.matches).length);

  // 3. Groups, courts, the other category and both tournament records are untouched.
  expect(groups).toEqual(before.groups);
  expect(courts).toEqual(before.courts);
  expect(tournaments[MEN]).toEqual(before.tournaments[MEN]);
  expect(tournaments[MIXED].status).toBe('group_stage');
  expect(tournaments[MIXED].settings).toEqual(before.tournaments[MIXED].settings);
  expect(tournaments[MIXED].knockoutBracket).toBeUndefined();

  // 4. Play the remaining real matches out (A and B groups, C1 v C2, the Men's group), then generate the knockout.
  const win = (id: string, winner: 1 | 2) => {
    const m = matches[id];
    const w = winner === 1 ? m.pair1Id : m.pair2Id;
    const [a, b] = winner === 1 ? [15, 9] : [9, 15];
    const set = { pair1Points: a, pair2Points: b, isComplete: true, winnerId: w };
    return { ...m, status: 'completed', completedAt: now, score: { sets: [set, set], setsWonByPair1: winner === 1 ? 2 : 0, setsWonByPair2: winner === 2 ? 2 : 0, totalPointsPair1: a * 2, totalPointsPair2: b * 2, winnerId: w, isComplete: true } };
  };
  const played: Record<string, Rec> = { ...matches };
  ['A', 'B'].forEach((g) => [1, 2, 3].forEach((n) => { played[`${MIXED}-${g}${n}`] = win(`${MIXED}-${g}${n}`, 1); }));
  played[`${MIXED}-C1`] = win(`${MIXED}-C1`, 1);
  [1, 2, 3].forEach((n) => { played[`${MEN}-A${n}`] = win(`${MEN}-A${n}`, 1); });
  await page.evaluate((m) => {
    localStorage.setItem('badminton-matches', JSON.stringify({ state: { matches: m }, version: 0 }));
  }, played);
  await page.reload();

  await page.goto(`/#/tournament/${MIXED}/knockout`);
  await page.getByRole('button', { name: 'Generate Bracket' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText(/Knockout bracket generated/)).toBeVisible();

  const t = (await read(page, 'badminton-tournaments', 'tournaments'))[MIXED];
  const ms = Object.values(await read(page, 'badminton-matches', 'matches') as Record<string, Rec>).filter((m) => m.tournamentId === MIXED && m.stage !== 'group');
  const inBracket = (b: Rec) => new Set<string>((b?.slots ?? []).flatMap((s: Rec) => [s.pair1Id, s.pair2Id]).filter(Boolean));
  const main = inBracket(t.knockoutBracket);
  const plate = inBracket(t.plateBracket);
  console.log('MAIN', [...main].sort().join(','), '| PLATE', [...plate].sort().join(','));
  console.log('MAIN slots', JSON.stringify(t.knockoutBracket.slots.map((s: Rec) => [s.stage, s.pair1Id, s.pair2Id, s.isBye])));
  console.log('PLATE slots', JSON.stringify((t.plateBracket?.slots ?? []).map((s: Rec) => [s.stage, s.pair1Id, s.pair2Id, s.isBye])));
  expect([...main].sort()).toEqual(['ma1', 'ma2', 'mb1', 'mb2', 'mc1', 'mc2']);
  expect(plate.has('mc3')).toBe(false);
  expect([...plate].sort()).toEqual(['ma3', 'mb3']);
  expect(ms.some((m) => m.pair1Id === 'mc3' || m.pair2Id === 'mc3')).toBe(false);

  // The Men's category is still exactly as it was after its own groups were played.
  const men = Object.values(await read(page, 'badminton-matches', 'matches') as Record<string, Rec>).filter((m) => m.tournamentId === MEN);
  expect(men).toHaveLength(3);
  expect((await read(page, 'badminton-tournaments', 'tournaments'))[MEN].knockoutBracket).toBeUndefined();
});
