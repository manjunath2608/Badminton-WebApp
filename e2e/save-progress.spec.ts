import { expect, test, type Page } from '@playwright/test';

const now = '2026-05-14T08:00:00.000Z';
const tid = 't-e2e-progress';

const emptyScore = () => ({
  sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false,
});

const pair = (id: string, teamName: string) => ({
  id,
  teamName,
  player1: { id: `${id}-p1`, name: `${teamName} One` },
  player2: { id: `${id}-p2`, name: `${teamName} Two` },
  tournamentId: tid,
  isActive: true,
  checkedIn: true,
  createdAt: now,
});

/** One best-of-3 group match (15 points per game) between Alpha and Bravo. */
async function seedBestOfThree(page: Page) {
  const payload = {
    activeTournamentId: tid,
    tournaments: {
      [tid]: {
        id: tid, name: 'Progress E2E', date: '2026-05-14', startsAt: '2026-05-14T09:00:00', endsAt: '2026-05-14T17:00:00',
        venue: 'Kista Racket Center', numberOfCourts: 1, status: 'group_stage', eventMode: 'shuttle_smashers',
        format: 'pool_to_bracket',
        settings: {
          pointsPerSet: 15, numberOfSets: 3, deuceRule: 'no_deuce', pairsAdvancingPerGroup: 1,
          thirdPlacePlayoff: true, numberOfGroups: 1, knockoutFormat: 'bracket',
        },
        createdAt: now, updatedAt: now,
      },
    },
    pairs: { p1: pair('p1', 'Alpha'), p2: pair('p2', 'Bravo') },
    groups: { g1: { id: 'g1', tournamentId: tid, name: 'A', pairIds: ['p1', 'p2'], matchIds: ['m1'], createdAt: now } },
    matches: {
      m1: {
        id: 'm1', tournamentId: tid, pair1Id: 'p1', pair2Id: 'p2', score: emptyScore(), status: 'scheduled',
        stage: 'group', groupId: 'g1', courtId: 'c1', createdAt: now,
      },
    },
    courts: { c1: { id: 'c1', tournamentId: tid, name: 'Court 1', status: 'available', matchesPlayed: 0 } },
  };
  await page.addInitScript((seed) => {
    Object.keys(localStorage).filter((k) => k.startsWith('badminton-')).forEach((k) => localStorage.removeItem(k));
    const wrap = (state: unknown) => JSON.stringify({ state, version: 0 });
    localStorage.setItem('badminton-tournaments', wrap({ tournaments: seed.tournaments, activeTournamentId: seed.activeTournamentId }));
    localStorage.setItem('badminton-pairs', wrap({ pairs: seed.pairs }));
    localStorage.setItem('badminton-matches', wrap({ matches: seed.matches }));
    localStorage.setItem('badminton-groups', wrap({ groups: seed.groups }));
    localStorage.setItem('badminton-courts', wrap({ courts: seed.courts }));
    localStorage.setItem('badminton-score-history', wrap({ events: {} }));
    localStorage.setItem('badminton-announcements', wrap({ announcements: {} }));
  }, payload);
}

const storedMatch = (page: Page) => page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('badminton-matches') || '{}');
  return raw.state.matches.m1;
});

test('saves a set between games without counting the match, then resumes on the next set', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedBestOfThree(page);
  await page.goto(`/#/tournament/${tid}/groups`);

  await page.getByRole('button', { name: /Score/i }).first().click();
  await page.getByLabel('Alpha Set 1 points').fill('15');
  await page.getByLabel('Bravo Set 1 points').fill('9');
  await page.getByTestId('save-progress').click();

  await expect(page.getByText(/Progress saved/i).first()).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(async () => (await storedMatch(page)).status).toBe('in_progress');
  expect((await storedMatch(page)).score.sets).toHaveLength(1);
  await expect(page.getByText('0/1 matches completed').first()).toBeVisible();

  // Reopens with set 1 kept and set 2 ready to enter.
  // The match is live now, so the button offers to continue it. No false "score conflict" banner either.
  await expect(page.getByText('Your Version')).toHaveCount(0);
  await page.getByRole('button', { name: /Continue scoring/i }).click();
  await expect(page.getByLabel('Alpha Set 1 points')).toHaveValue('15');
  await expect(page.getByLabel('Bravo Set 1 points')).toHaveValue('9');
  await page.getByLabel('Alpha Set 2 points').fill('15');
  await page.getByLabel('Bravo Set 2 points').fill('11');
  await page.getByRole('button', { name: 'Save Score' }).click();

  await expect(page.getByText('1/1 matches completed').first()).toBeVisible();
  expect((await storedMatch(page)).status).toBe('completed');
});

test('refuses to "save progress" once the match is already decided', async ({ page }) => {
  await seedBestOfThree(page);
  await page.goto(`/#/tournament/${tid}/groups`);

  await page.getByRole('button', { name: /Score/i }).first().click();
  await page.getByLabel('Alpha Set 1 points').fill('15');
  await page.getByLabel('Bravo Set 1 points').fill('9');
  await page.getByLabel('Alpha Set 2 points').fill('15');
  await page.getByLabel('Bravo Set 2 points').fill('11');
  await page.getByTestId('save-progress').click();

  await expect(page.getByText(/already decided/i)).toBeVisible();
  expect((await storedMatch(page)).status).toBe('in_progress');
});
