import { describe, expect, it } from 'vitest';
import { buildEventBriefing, DEFAULT_EXTRA_RULES, DEFAULT_HOW_TO_PAY, formatEventDates, formatSek } from '../eventBriefing';
import type { Tournament } from '../../types';

function t(overrides: Record<string, unknown> = {}): Tournament {
  return {
    id: 'root', name: 'Shuttle Smashers Tournament 2026', date: '2026-05-02', venue: 'Main Hall', numberOfCourts: 3,
    status: 'registration', format: 'pool_to_bracket',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as unknown as Tournament;
}
const NOW = Date.parse('2026-04-01T10:00:00Z');
const text = (b: ReturnType<typeof buildEventBriefing>) => b.ruleSets.flatMap((r) => [...r.format, ...r.scoring, ...r.standings, r.plate?.text ?? '']).join('\n');

describe('buildEventBriefing', () => {
  it('uses the tournament name as the default title and Stockholm 24h dates', () => {
    const b = buildEventBriefing(t({ startsAt: '2026-05-02T07:30:00Z', endsAt: '2026-05-02T15:00:00Z' }), [], NOW);
    expect(b.title).toBe('Shuttle Smashers Tournament 2026');
    expect(b.dateLabel).toContain('09:30');
    expect(b.dateLabel).toContain('17:00');
    expect(b.venue).toBe('Main Hall');
  });

  it('lets the organizer override title, welcome, venue and date', () => {
    const b = buildEventBriefing(t({ registrationInfo: { title: 'Smash 26', welcomeText: ' Hi ', venueOverride: 'Hall B', dateText: 'Spring' } }), [], NOW);
    expect([b.title, b.welcomeText, b.venue, b.dateLabel]).toEqual(['Smash 26', 'Hi', 'Hall B', 'Spring']);
  });

  it('formats date-only values without timezone drift', () => {
    expect(formatEventDates({ date: '2026-05-02' })).toContain('2 May 2026');
  });

  it('describes pool_to_bracket with standings, scoring and third-place playoff, no plate by default', () => {
    const b = buildEventBriefing(t(), [], NOW);
    const out = text(b);
    expect(out).toContain('top 2 teams of each group');
    expect(out).toContain('best of 3 games to 21 points');
    expect(out).toContain('maximum of 30 points');
    expect(out).toContain('most wins, 2) head-to-head');
    expect(out).toContain('third-place playoff');
    expect(b.ruleSets[0].plate).toBeNull();
    expect(out).not.toContain('Plate');
  });

  it('derives deuce cap, no deuce and kill game from settings', () => {
    const capped = buildEventBriefing(t({ settings: { pointsPerSet: 15, numberOfSets: 1, deuceRule: 'standard', deuceCap: 20, pairsAdvancingPerGroup: 1, thirdPlacePlayoff: false } }), [], NOW);
    expect(text(capped)).toContain('single game to 15 points');
    expect(text(capped)).toContain('maximum of 20 points');
    const noDeuce = buildEventBriefing(t({ settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: false } }), [], NOW);
    expect(text(noDeuce)).toContain('No deuce');
    const kill = buildEventBriefing(t({ settings: { pointsPerSet: 21, numberOfSets: 2, deuceRule: 'standard', killGamePoints: 5, pairsAdvancingPerGroup: 1, thirdPlacePlayoff: false } }), [], NOW);
    expect(text(kill)).toContain('kill game is played to 5 points');
  });

  it('describes round robin and single elimination', () => {
    const rr = text(buildEventBriefing(t({ format: 'round_robin' }), [], NOW));
    expect(rr).toContain('no knockout stage');
    expect(rr).toContain('head-to-head');
    const se = text(buildEventBriefing(t({ format: 'single_elimination' }), [], NOW));
    expect(se).toContain('lose once and you are out');
    expect(se).not.toContain('head-to-head');
    expect(se).toContain('third-place playoff');
  });

  const withKo = (ko: Record<string, unknown>, extra: Record<string, unknown> = {}, adv = 2) => t({
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: adv, thirdPlacePlayoff: true, knockoutSettings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', ...ko } },
    ...extra,
  });

  it('generates the plate paragraph from settings.knockoutSettings with the default and a custom label', () => {
    const on = buildEventBriefing(withKo({ plateEnabled: true }), [], NOW);
    expect(on.ruleSets[0].plate?.label).toBe('Plate');
    expect(on.ruleSets[0].plate?.text).toMatch(/not eliminated.*separate Plate knockout bracket.*Plate champion/);
    const custom = buildEventBriefing(withKo({ plateEnabled: true, plateLabel: 'Consolation' }), [], NOW);
    expect(custom.ruleSets[0].plate?.text).toContain('Consolation champion');
    const winners = buildEventBriefing(withKo({ plateEnabled: true }, {}, 1), [], NOW);
    expect(winners.ruleSets[0].plate?.text).toContain('do not win their group');
  });

  it('describes a plate limited by plateMaxRank with the real label (3rd-4th when 2 advance)', () => {
    const b = buildEventBriefing(withKo({ plateEnabled: true, plateLabel: 'Silver', plateMaxRank: 4 }), [], NOW);
    const p = b.ruleSets[0].plate;
    expect(p?.label).toBe('Silver');
    expect(p?.text).toContain('teams finishing 3rd\u20134th in their group play the Silver');
    expect(p?.text).toContain('Teams finishing lower are eliminated');
    expect(p?.text).not.toContain('not eliminated');
  });

  it('ignores plate fields that are not under settings.knockoutSettings, and a disabled or round-robin knockout', () => {
    expect(buildEventBriefing(t({ knockoutSettings: { plateEnabled: true } }), [], NOW).ruleSets[0].plate).toBeNull();
    expect(buildEventBriefing(withKo({ plateEnabled: false }), [], NOW).ruleSets[0].plate).toBeNull();
    const rr = t({ settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true, knockoutFormat: 'round_robin_points', knockoutSettings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', plateEnabled: true } } });
    expect(buildEventBriefing(rr, [], NOW).ruleSets[0].plate).toBeNull();
  });

  it('lets a category override the event plate default (explicit off wins, otherwise the event applies)', () => {
    const root = withKo({ plateEnabled: true, plateLabel: 'Silver' });
    const catOff = withKo({ plateEnabled: false }, { id: 'c1', parentTournamentId: 'root' });
    expect(buildEventBriefing(root, [catOff], NOW).ruleSets[0].plate).toBeNull();
    const catInherit = t({ id: 'c2', parentTournamentId: 'root' });
    expect(buildEventBriefing(root, [catInherit], NOW).ruleSets[0].plate?.label).toBe('Silver');
  });

  it('does not add a plate to formats without a pool-to-knockout stage', () => {
    expect(buildEventBriefing(withKo({ plateEnabled: true }, { format: 'single_elimination' }), [], NOW).ruleSets[0].plate).toBeNull();
  });

  it('prices: 300 per team = 150 per person, overrides, formatting, free', () => {
    const cats = [t({ id: 'c1', parentTournamentId: 'root', categoryLabel: "Men's Doubles - Intermediate" }), t({ id: 'c2', parentTournamentId: 'root', categoryLabel: 'Mixed' })];
    const b = buildEventBriefing(t({ registrationInfo: { categoryFees: { c2: 1200 } } }), cats, NOW, { c1: 4 });
    expect(b.price.defaultPerTeam).toBe(300);
    expect(b.price.defaultPerPerson).toBe(150);
    expect(b.categories[0]).toMatchObject({ label: "Men's Doubles - Intermediate", feePerTeam: 300, feePerPerson: 150, feeIsOverride: false, teamCount: 4, open: true });
    expect(b.categories[1]).toMatchObject({ feePerTeam: 1200, feePerPerson: 600, feeIsOverride: true, teamCount: 0 });
    expect(formatSek(1200).replace(/\s/g, ' ')).toBe('1 200 SEK');
    expect(formatSek(1234567).replace(/\s/g, ' ')).toBe('1 234 567 SEK');
    expect(buildEventBriefing(t({ registrationInfo: { entryFeePerTeam: 450 } }), [], NOW).price.defaultPerPersonLabel.replace(/\s/g, ' ')).toBe('225 SEK');
    expect(buildEventBriefing(t({ registrationInfo: { entryFeePerTeam: 0 } }), [], NOW).price.defaultPerTeamLabel).toBe('Free');
    expect(buildEventBriefing(t({ registrationInfo: { entryFeePerTeam: -5 } }), [], NOW).price.defaultPerTeam).toBe(300);
  });

  it('shows the payment fallback only when no payment text exists', () => {
    expect(buildEventBriefing(t(), [], NOW).price).toMatchObject({ howToPay: DEFAULT_HOW_TO_PAY, paymentFallback: null });
    expect(buildEventBriefing(t({ registrationInfo: { howToPay: 'Swish to X' } }), [], NOW).price).toMatchObject({ howToPay: 'Swish to X', paymentFallback: null });
  });

  it('extra rules: defaults flagged, custom list, and cleared list', () => {
    const d = buildEventBriefing(t(), [], NOW).extraRules;
    expect(d).toEqual({ bullets: [...DEFAULT_EXTRA_RULES], isDefault: true });
    expect(buildEventBriefing(t({ registrationInfo: { extraRules: ['A', ' ', 'B'] } }), [], NOW).extraRules).toEqual({ bullets: ['A', 'B'], isDefault: false });
    expect(buildEventBriefing(t({ registrationInfo: { extraRules: [''] } }), [], NOW).extraRules).toEqual({ bullets: [], isDefault: false });
  });

  it('splits rule sets only when categories differ', () => {
    const a = t({ id: 'a', categoryLabel: 'A' });
    const b = t({ id: 'b', categoryLabel: 'B', format: 'round_robin' });
    expect(buildEventBriefing(t(), [a, t({ id: 'a2', categoryLabel: 'A2' })], NOW).ruleSets).toHaveLength(1);
    const split = buildEventBriefing(t(), [a, b], NOW).ruleSets;
    expect(split).toHaveLength(2);
    expect(split[1].appliesTo).toEqual(['B']);
  });
});
