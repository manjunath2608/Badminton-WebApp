import { expect, test, type Page } from '@playwright/test';

const now = '2026-05-14T08:00:00.000Z';

function emptyScore() {
  return {
    sets: [],
    setsWonByPair1: 0,
    setsWonByPair2: 0,
    totalPointsPair1: 0,
    totalPointsPair2: 0,
    isComplete: false,
  };
}

function completedScore(pair1Id: string, pair2Id: string, pair1Points = 21, pair2Points = 10) {
  const winnerId = pair1Points > pair2Points ? pair1Id : pair2Id;
  return {
    sets: [{ pair1Points, pair2Points, isComplete: true, winnerId }],
    setsWonByPair1: winnerId === pair1Id ? 1 : 0,
    setsWonByPair2: winnerId === pair2Id ? 1 : 0,
    totalPointsPair1: pair1Points,
    totalPointsPair2: pair2Points,
    winnerId,
    isComplete: true,
  };
}

function pair(id: string, teamName: string, tournamentId: string) {
  return {
    id,
    teamName,
    player1: { id: `${id}-p1`, name: `${teamName} One` },
    player2: { id: `${id}-p2`, name: `${teamName} Two` },
    tournamentId,
    isActive: true,
    checkedIn: true,
    createdAt: now,
  };
}

async function seedStores(page: Page, seed: {
  activeTournamentId: string;
  tournaments: Record<string, unknown>;
  pairs: Record<string, unknown>;
  matches?: Record<string, unknown>;
  groups?: Record<string, unknown>;
  courts?: Record<string, unknown>;
}) {
  await page.addInitScript((payload) => {
    Object.keys(localStorage)
      .filter((key) => key.startsWith('badminton-') && !key.startsWith('badminton-my-pair-'))
      .forEach((key) => localStorage.removeItem(key));

    const wrap = (state: unknown) => JSON.stringify({ state, version: 0 });
    localStorage.setItem('badminton-tournaments', wrap({
      tournaments: payload.tournaments,
      activeTournamentId: payload.activeTournamentId,
    }));
    localStorage.setItem('badminton-pairs', wrap({ pairs: payload.pairs }));
    localStorage.setItem('badminton-matches', wrap({ matches: payload.matches || {} }));
    localStorage.setItem('badminton-groups', wrap({ groups: payload.groups || {} }));
    localStorage.setItem('badminton-courts', wrap({ courts: payload.courts || {} }));
    localStorage.setItem('badminton-score-history', wrap({ events: {} }));
    localStorage.setItem('badminton-announcements', wrap({ announcements: {} }));
  }, seed);
}

function groupStageSeed() {
  const tid = 't-e2e-group';
  const tournaments = {
    [tid]: {
      id: tid,
      name: 'Game Day E2E Group',
      date: '2026-05-14',
      startsAt: '2026-05-14T09:00:00',
      endsAt: '2026-05-14T17:00:00',
      venue: 'Kista Racket Center',
      numberOfCourts: 1,
      status: 'group_stage',
      eventMode: 'shuttle_smashers',
      format: 'pool_to_bracket',
      settings: {
        pointsPerSet: 21,
        numberOfSets: 1,
        deuceRule: 'standard',
        pairsAdvancingPerGroup: 1,
        thirdPlacePlayoff: true,
        numberOfGroups: 1,
        knockoutFormat: 'bracket',
      },
      createdAt: now,
      updatedAt: now,
    },
  };
  const pairs = {
    p1: pair('p1', 'Alpha', tid),
    p2: pair('p2', 'Bravo', tid),
  };
  return {
    activeTournamentId: tid,
    tournaments,
    pairs,
    groups: {
      g1: {
        id: 'g1',
        tournamentId: tid,
        name: 'A',
        pairIds: ['p1', 'p2'],
        matchIds: ['m-group-1'],
        createdAt: now,
      },
    },
    matches: {
      'm-group-1': {
        id: 'm-group-1',
        tournamentId: tid,
        pair1Id: 'p1',
        pair2Id: 'p2',
        score: emptyScore(),
        status: 'scheduled',
        stage: 'group',
        groupId: 'g1',
        courtId: 'c1',
        createdAt: now,
      },
    },
    courts: {
      c1: {
        id: 'c1',
        tournamentId: tid,
        name: 'Court 1',
        status: 'available',
        matchesPlayed: 0,
      },
    },
  };
}

function completionSeed() {
  const tid = 't-e2e-complete';
  const tournaments = {
    [tid]: {
      id: tid,
      name: 'Game Day E2E Finals',
      date: '2026-05-14',
      startsAt: '2026-05-14T09:00:00',
      endsAt: '2026-05-14T17:00:00',
      venue: 'Kista Racket Center',
      numberOfCourts: 2,
      status: 'knockout',
      eventMode: 'shuttle_smashers',
      format: 'single_elimination',
      settings: {
        pointsPerSet: 21,
        numberOfSets: 1,
        deuceRule: 'standard',
        pairsAdvancingPerGroup: 1,
        thirdPlacePlayoff: true,
        numberOfGroups: 0,
        knockoutFormat: 'bracket',
      },
      knockoutBracket: {
        id: 'bracket-final',
        tournamentId: tid,
        createdAt: now,
        slots: [{
          id: 'slot-final',
          stage: 'final',
          position: 0,
          pair1Id: 'p1',
          pair2Id: 'p2',
          matchId: 'm-final',
        }],
      },
      createdAt: now,
      updatedAt: now,
    },
  };
  const pairs = {
    p1: pair('p1', 'Alpha', tid),
    p2: pair('p2', 'Bravo', tid),
  };
  return {
    activeTournamentId: tid,
    tournaments,
    pairs,
    matches: {
      'm-final': {
        id: 'm-final',
        tournamentId: tid,
        pair1Id: 'p1',
        pair2Id: 'p2',
        score: emptyScore(),
        status: 'scheduled',
        stage: 'final',
        createdAt: now,
      },
    },
    courts: {},
  };
}

function roundRobinKnockoutSeed() {
  const tid = 't-e2e-rr-knockout';
  const tournaments = {
    [tid]: {
      id: tid,
      name: 'Game Day E2E Final Pool',
      date: '2026-05-14',
      startsAt: '2026-05-14T09:00:00',
      endsAt: '2026-05-14T17:00:00',
      venue: 'Kista Racket Center',
      numberOfCourts: 3,
      status: 'knockout',
      eventMode: 'shuttle_smashers',
      format: 'pool_to_round_robin_playoff',
      settings: {
        pointsPerSet: 21,
        numberOfSets: 1,
        deuceRule: 'standard',
        pairsAdvancingPerGroup: 2,
        thirdPlacePlayoff: false,
        numberOfGroups: 2,
        knockoutFormat: 'round_robin_points',
      },
      createdAt: now,
      updatedAt: now,
    },
  };
  const pairs = {
    p1: pair('p1', 'Alpha', tid),
    p2: pair('p2', 'Bravo', tid),
    p3: pair('p3', 'Charlie', tid),
    p4: pair('p4', 'Delta', tid),
  };

  return {
    activeTournamentId: tid,
    tournaments,
    pairs,
    groups: {
      g1: {
        id: 'g1',
        tournamentId: tid,
        name: 'A',
        pairIds: ['p1', 'p2'],
        matchIds: ['m-group-a'],
        createdAt: now,
      },
      g2: {
        id: 'g2',
        tournamentId: tid,
        name: 'B',
        pairIds: ['p3', 'p4'],
        matchIds: ['m-group-b'],
        createdAt: now,
      },
    },
    matches: {
      'm-group-a': {
        id: 'm-group-a',
        tournamentId: tid,
        pair1Id: 'p1',
        pair2Id: 'p2',
        score: completedScore('p1', 'p2', 21, 12),
        status: 'completed',
        stage: 'group',
        groupId: 'g1',
        completedAt: now,
        createdAt: now,
      },
      'm-group-b': {
        id: 'm-group-b',
        tournamentId: tid,
        pair1Id: 'p3',
        pair2Id: 'p4',
        score: completedScore('p3', 'p4', 21, 14),
        status: 'completed',
        stage: 'group',
        groupId: 'g2',
        completedAt: now,
        createdAt: now,
      },
      'm-rr-1': {
        id: 'm-rr-1',
        tournamentId: tid,
        pair1Id: 'p1',
        pair2Id: 'p3',
        score: emptyScore(),
        status: 'scheduled',
        stage: 'knockout_round_robin',
        round: 1,
        scheduledTime: '2026-05-14T12:00:00',
        createdAt: now,
      },
      'm-rr-2': {
        id: 'm-rr-2',
        tournamentId: tid,
        pair1Id: 'p2',
        pair2Id: 'p4',
        score: emptyScore(),
        status: 'scheduled',
        stage: 'knockout_round_robin',
        round: 1,
        scheduledTime: '2026-05-14T12:00:00',
        createdAt: now,
      },
      'm-rr-3': {
        id: 'm-rr-3',
        tournamentId: tid,
        pair1Id: 'p1',
        pair2Id: 'p4',
        score: emptyScore(),
        status: 'scheduled',
        stage: 'knockout_round_robin',
        round: 2,
        scheduledTime: '2026-05-14T12:20:00',
        createdAt: now,
      },
    },
    courts: {},
  };
}

test('persists tournament state across reloads', async ({ page }) => {
  const seed = groupStageSeed();
  await seedStores(page, seed);

  await page.goto(`/#/tournament/${seed.activeTournamentId}/dashboard`);
  await expect(page.getByRole('heading', { name: 'Game Day E2E Group', level: 2 })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Game Day E2E Group', level: 2 })).toBeVisible();
  await expect(page.getByText('Alpha').first()).toBeVisible();
});

test('scores a live group match from a mobile viewport', async ({ page }) => {
  const seed = groupStageSeed();
  await page.setViewportSize({ width: 390, height: 844 });
  await seedStores(page, seed);

  await page.goto(`/#/tournament/${seed.activeTournamentId}/groups`);
  await page.getByRole('button', { name: /Score/i }).first().click();

  await page.getByLabel('Alpha Set 1 points').fill('21');
  await page.getByLabel('Bravo Set 1 points').fill('10');
  await page.getByRole('button', { name: 'Save Score' }).click();

  await expect(page.getByText('1/1 matches completed').first()).toBeVisible();
  await expect(page.getByRole('row', { name: /1 Alpha 1 0 \+11/ })).toBeVisible();
});

test('keeps seeded data usable through offline and recovery events', async ({ page, context }) => {
  const seed = groupStageSeed();
  await seedStores(page, seed);

  await page.goto(`/#/tournament/${seed.activeTournamentId}/dashboard`);
  await expect(page.getByRole('heading', { name: 'Game Day E2E Group', level: 2 })).toBeVisible();

  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.getByRole('heading', { name: 'Game Day E2E Group', level: 2 })).toBeVisible();

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Game Day E2E Group', level: 2 })).toBeVisible();
});

test('completes a knockout final and shows the podium', async ({ page }) => {
  const seed = completionSeed();
  await seedStores(page, seed);

  await page.goto(`/#/tournament/${seed.activeTournamentId}/knockout`);
  await expect(page.getByText('Road to the final')).toBeVisible();
  await page.getByRole('button', { name: /Enter Score/i }).click();

  await page.getByLabel('Alpha Set 1 points').fill('21');
  await page.getByLabel('Bravo Set 1 points').fill('12');
  await page.getByRole('button', { name: 'Save Score' }).click();

  await expect(page.getByText('Tournament Complete')).toBeVisible();
  await expect(page.getByText('Winners Podium')).toBeVisible();
  await expect(page.getByText('Alpha').first()).toBeVisible();
});

test('shows round-robin knockout finals in the bracket map structure', async ({ page }) => {
  const seed = roundRobinKnockoutSeed();
  await seedStores(page, seed);

  await page.goto(`/#/tournament/${seed.activeTournamentId}/knockout`);

  await expect(page.getByText('Bracket Map')).toBeVisible();
  await expect(page.getByText('Road to the final')).toBeVisible();
  await expect(page.getByText('Wave 1')).toBeVisible();
  await expect(page.getByText('Wave 2')).toBeVisible();
  await expect(page.getByText('Final-pool standings')).toBeVisible();
  await expect(page.getByText('Finals Board')).toHaveCount(0);
});

test('repairs orphan knockout records before regenerating a bracket', async ({ page }) => {
  const seed = groupStageSeed();
  seed.tournaments[seed.activeTournamentId] = {
    ...seed.tournaments[seed.activeTournamentId],
    status: 'knockout',
  };
  seed.matches['m-group-1'] = {
    ...seed.matches['m-group-1'],
    score: completedScore('p1', 'p2'),
    status: 'completed',
    completedAt: now,
  };
  seed.matches['m-orphan-final'] = {
    id: 'm-orphan-final',
    tournamentId: seed.activeTournamentId,
    pair1Id: 'p1',
    pair2Id: 'p2',
    score: emptyScore(),
    status: 'scheduled',
    stage: 'final',
    createdAt: now,
  };
  await seedStores(page, seed);

  await page.goto(`/#/tournament/${seed.activeTournamentId}/knockout`);
  await expect(page.getByText('Old Finals Need Reset')).toBeVisible();
  await page.getByRole('button', { name: /Reset Old Finals/i }).click();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByText('Ready to Generate Bracket')).toBeVisible();
  await page.getByRole('button', { name: /^Generate Bracket$/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByText('Road to the final')).toBeVisible();
  await expect(page.getByText('Alpha').first()).toBeVisible();
});

test('a player remembers a pair and shares a read-only match without replacing the recipient’s preference', async ({ page }) => {
  const seed = groupStageSeed();
  await seedStores(page, seed);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: (data: ShareData) => {
      sessionStorage.setItem('test-shared-match', data.url || '');
      return Promise.resolve();
    } });
  });
  const path = '/#/tournament/' + seed.activeTournamentId + '/follow';
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  const card = page.getByRole('region', { name: 'My next match' });
  await card.getByRole('button', { name: 'Choose my pair' }).click();
  await page.getByRole('searchbox', { name: 'Find a pair' }).fill('alp');
  await page.getByRole('button', { name: 'Alpha', exact: true }).click();
  await expect(card).toContainText('Alpha vs Bravo');
  await expect(card).toContainText('Court 1 · Up next');
  await card.getByRole('button', { name: 'Share my match' }).click();
  const url = await page.evaluate(() => sessionStorage.getItem('test-shared-match'));
  expect(url).toContain('/follow?pair=p1&match=m-group-1');
  await card.getByRole('button', { name: 'Change pair' }).click();
  await page.getByRole('button', { name: 'Bravo', exact: true }).click();
  await page.goto(url!);
  await expect(card).toContainText('Alpha vs Bravo');
  await page.goto(path);
  await page.reload();
  await expect(card).toContainText('Bravo vs Alpha');
});
