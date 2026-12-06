import { expect, test, type Page } from '@playwright/test';

async function scoreByTeamNumber(page: Page) {
  const dialog = page.getByRole('dialog');
  const scores = dialog.getByRole('spinbutton');
  const teams = await scores.evaluateAll(inputs => inputs.map(input => Number(input.getAttribute('aria-label')?.match(/Team (\d+)/)?.[1])));
  expect(teams).toHaveLength(2);
  expect(teams.every(Number.isFinite)).toBe(true);
  for (const [index, team] of teams.entries()) {
    await scores.nth(index).fill(team === Math.min(...teams) ? '21' : '12');
  }
  await dialog.getByRole('button', { name: 'Save Score', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  return teams.sort((a, b) => a - b);
}

test('runs an eight-pair tournament from registration to the public results', async ({ page, context }) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(7_500);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors: string[] = [];
  context.on('weberror', err => errors.push(err.error().message));
  await page.goto('/#/tournaments');
  await page.getByRole('button', { name: 'Create tournament', exact: true }).click();
  await page.getByPlaceholder('e.g. Spring Championship 2026').fill('Club doubles');
  await page.getByLabel('Start date').fill('2027-03-06');
  await expect(page.getByLabel('End date')).toHaveValue('2027-03-06');
  await page.getByLabel('End time').fill('08:00');
  const create = page.getByRole('button', { name: 'Create Tournament', exact: true });
  await create.click();
  await expect(page.getByText('Choose an end time after the tournament starts.')).toBeVisible();
  await page.getByLabel('End time').fill('17:00');
  await page.getByLabel('Number of Courts').fill('3');
  await page.getByLabel('Knockout Format').selectOption('bracket');
  await page.getByLabel('Sets per Match').selectOption('1');
  await page.getByLabel('Groups', { exact: true }).selectOption('2');
  await page.getByLabel('Teams Advancing').selectOption('2');
  await page.getByRole('button', { name: 'Create Tournament', exact: true }).click();
  await expect(page).toHaveURL(/\/registration$/);
  const tournamentUrl = page.url().replace(/\/registration$/, '');
  for (let n = 1; n <= 8; n++) {
    await page.getByRole('button', { name: 'Add Pair', exact: true }).click();
    await page.getByLabel('Team Name').fill('Team ' + n);
    await page.getByLabel('Player 1 Name').fill('Alex ' + n);
    await page.getByLabel('Player 2 Name').fill('Kim ' + n);
    await page.getByRole('button', { name: 'Register Pair' }).click();
  }
  await page.getByRole('button', { name: 'Check in all' }).click();
  await expect(page.getByText('8/8 teams checked in')).toBeVisible();
  await page.getByRole('button', { name: /Proceed to Group Stage/ }).click();
  await page.getByRole('button', { name: 'Auto Generate Groups' }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText('0/12 matches completed')).toBeVisible();

  const spectator = await context.newPage();
  await spectator.goto(tournamentUrl + '/follow');
  await expect(spectator.getByRole('region', { name: 'My next match' })).toBeVisible();
  const groupGames = new Set<string>();
  for (let n = 0; n < 12; n++) {
    await page.getByRole('button', { name: /^Score Team/ }).first().click();
    groupGames.add((await scoreByTeamNumber(page)).join('-'));
  }
  expect(groupGames.size).toBe(12);
  await expect(page.getByText('12/12 matches completed')).toBeVisible();
  await page.getByRole('button', { name: /Advance to Knockout/ }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Generate Bracket', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  const semis: number[][] = [];
  for (let n = 0; n < 4; n++) {
    await page.getByRole('button', { name: 'Enter Score' }).first().click();
    const teams = await scoreByTeamNumber(page);
    if (n < 2) semis.push(teams);
    else expect([semis.map(s => s[0]).sort(), semis.map(s => s[1]).sort()]).toContainEqual(teams);
  }
  await spectator.reload();
  const podium = spectator.getByRole('region', { name: 'Final podium' });
  const finalists = semis.map(s => s[0]);
  const bronze = Math.min(...semis.map(s => s[1]));
  await expect(podium.getByRole('listitem')).toHaveText([
    /1st placeTeam 1/, new RegExp('2nd placeTeam ' + Math.max(...finalists)), new RegExp('3rd placeTeam ' + bronze),
  ]);
  await page.goto(tournamentUrl + '/history');
  await expect(page.getByRole('heading', { name: 'Score History' })).toBeVisible();
  await page.goto(tournamentUrl + '/print');
  await expect(page.getByRole('heading', { name: 'Club doubles' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Knockout Bracket' })).toBeVisible();
  await expect(spectator.getByRole('button', { name: /Enter Score|Save Score/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});
