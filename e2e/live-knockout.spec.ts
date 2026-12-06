import { expect, test } from '@playwright/test';

test('a referee can score a confirmed semifinal and finish the other groups before opening the full draw', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('rolling-fixture')) return;
    const tid = 'rolling';
    const settings = { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'no_deuce', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true, knockoutFormat: 'bracket' };
    const now = '2026-03-10T09:00:00Z';
    const save = (key: string, value: unknown) => localStorage.setItem('badminton-' + key, JSON.stringify({ state: value, version: 0 }));
    const pairs: Record<string, unknown> = {}, groups: Record<string, unknown> = {}, matches: Record<string, unknown> = {};
    for (const id of ['A', 'B', 'C', 'D']) {
      const pairIds = [id + '1', id + '2'];
      pairIds.forEach(p => { pairs[p] = { id: p, teamName: p, player1: { id: p + 'x', name: p }, player2: { id: p + 'y', name: p },
        tournamentId: tid, isActive: true, checkedIn: true, createdAt: now }; });
      const done = id === 'A' || id === 'C';
      groups[id] = { id, tournamentId: tid, pairIds, matchIds: [id + 'm'], name: id, createdAt: now };
      matches[id + 'm'] = { id: id + 'm', groupId: id, stage: 'group', tournamentId: tid, pair1Id: pairIds[0], pair2Id: pairIds[1],
        status: done ? 'completed' : 'scheduled', round: 1, createdAt: now,
        score: { sets: [], setsWonByPair1: done ? 1 : 0, setsWonByPair2: 0, totalPointsPair1: done ? 21 : 0, totalPointsPair2: 0,
          winnerId: done ? pairIds[0] : undefined, isComplete: done } };
    }
    save('tournaments', { activeTournamentId: tid, tournaments: { [tid]: { id: tid, name: 'Rolling draw', date: '2026-03-10', status: 'group_stage',
      format: 'pool_to_bracket', venue: 'Club', numberOfCourts: 4, settings, createdAt: now, updatedAt: now } } });
    save('pairs', { pairs }); save('groups', { groups }); save('matches', { matches });
    localStorage.setItem('rolling-fixture', '1');
  });
  const base = '/#/tournament/rolling';
  await page.goto(base + '/follow?pair=A1&match=main%3Asemifinal%3A0');
  const matchCard = page.getByRole('region', { name: 'My next match' });
  await expect(matchCard).toContainText('Confirmed');
  await expect(matchCard).toContainText('A1 vs C1');
  await page.goto(base + '/groups');
  await page.getByRole('button', { name: 'View live knockout draw' }).click();
  await expect(page.getByRole('button', { name: 'Start scoring' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Start scoring' }).click();
  await page.getByRole('spinbutton', { name: /A1 .* points/ }).fill('21');
  await page.getByRole('spinbutton', { name: /C1 .* points/ }).fill('12');
  await page.getByRole('button', { name: 'Save Score', exact: true }).click();
  await expect(page.getByText('Final score', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Final score', { exact: true })).toBeVisible();
  await page.goto(base + '/follow');
  const publicDraw = page.getByRole('region').filter({ has: page.getByRole('heading', { name: 'Live knockout draw' }) });
  await expect(page.getByRole('heading', { name: 'Live knockout draw' })).toBeVisible();
  await expect(publicDraw.getByRole('button', { name: /scoring/ })).toHaveCount(0);
  await page.goto(base + '/groups');
  for (const g of ['B', 'D']) {
    await page.getByRole('button', { name: 'Score ' + g + '1 vs ' + g + '2', exact: true }).click();
    await page.getByRole('spinbutton', { name: new RegExp(g + '1 .* points') }).fill('21');
    await page.getByRole('spinbutton', { name: new RegExp(g + '2 .* points') }).fill('10');
    await page.getByRole('button', { name: 'Save Score', exact: true }).click();
  }
  await page.goto(base + '/knockout');
  await page.getByRole('button', { name: 'Open full knockout stage' }).click();
  await expect.poll(() => page.evaluate(() => {
    const t = JSON.parse(localStorage.getItem('badminton-tournaments')!).state.tournaments.rolling;
    const matches = Object.values(JSON.parse(localStorage.getItem('badminton-matches')!).state.matches) as { stage: string; score: { winnerId?: string } }[];
    return [t.knockoutBracket?.slots.find((s: {stage: string}) => s.stage === 'final')?.pair1Id,
      t.knockoutBracket?.slots.find((s: {stage: string}) => s.stage === 'third_place')?.pair1Id,
      matches.filter(m => m.stage === 'semifinal' && m.score.winnerId === 'A1').length];
  })).toEqual(['A1', 'C1', 1]);
  await page.goto(base + '/follow?pair=A1&match=main%3Asemifinal%3A0');
  await expect(matchCard).toContainText('A1 won.');
  await matchCard.getByRole('button', { name: 'Show next match' }).click();
  await expect(matchCard).toContainText('Awaiting opponent');
  await expect(matchCard).toContainText('Winner of Semi-Final 2');
});
