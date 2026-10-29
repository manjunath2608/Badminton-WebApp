import { describe, expect, it } from 'vitest';
import { buildEventBriefing, DEFAULT_HOW_TO_PAY, DEFAULT_RULES_SECTIONS, DEFAULT_RULES_SUMMARY, formatEventDates, formatSek, parseRulesText, rulesToText } from '../eventBriefing';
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
const rulesText = (b: ReturnType<typeof buildEventBriefing>) => rulesToText(b.rules.sections);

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

  it('shows the organizer-written default rules, not generated text', () => {
    const b = buildEventBriefing(t(), [], NOW);
    expect(b.rules.isDefault).toBe(true);
    expect(b.rules.summary).toBe(DEFAULT_RULES_SUMMARY);
    expect(b.rules.sections.map((sec) => sec.heading)).toEqual(['Format', 'Scoring', 'Equipment and Court Rules']);
    const out = rulesText(b);
    expect(out).toContain('Top Tier Knockout: Single elimination. Lose once and you\u2019re out.');
    expect(out).toContain('Bottom Tier Knockout: Single elimination. The winner takes 3rd place. \u{1F949}');
    expect(out).toContain('Group Stage: Best of 3 games to 15 points, rally point, no deuce: the first team to 15 wins the game.');
    expect(out).toContain('Knockouts (both tiers): Best of 3 games to 21 points, rally point, no deuce: the first team to 21 wins the game.');
    expect(out).toContain('* \u{1F3F8} Shuttles: Games are played with Yonex Mavis 350, provided by the organizer.');
  });

  it('is identical whatever the tournament settings or plate configuration are (no generated paragraphs)', () => {
    const plated = t({ settings: { pointsPerSet: 11, numberOfSets: 1, deuceRule: 'no_deuce', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: false, knockoutSettings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', plateEnabled: true, plateLabel: 'Consolation' } } });
    const b = buildEventBriefing(plated, [], NOW);
    expect(b.rules.sections).toEqual(DEFAULT_RULES_SECTIONS);
    const out = rulesText(b);
    expect(out).not.toMatch(/Consolation|Plate|Group standings|head-to-head|maximum of|11 points/);
    expect('ruleSets' in b).toBe(false);
  });

  it('does not repeat the old default notes', () => {
    const b = buildEventBriefing(t(), [], NOW);
    expect(b.extraRules).toEqual([]);
    expect(rulesText(b).match(/walkover/g)).toHaveLength(1);
    expect(rulesText(b).match(/Shuttles/g)).toHaveLength(1);
  });

  it('uses the organizer\u2019s own rules when customised, ignoring malformed data', () => {
    const custom = [{ heading: 'House rules', blocks: [{ type: 'p', text: 'Be kind' }, { type: 'ul', items: ['A', ' ', 'B'] }] }, { nope: 1 }];
    const b = buildEventBriefing(t({ registrationInfo: { rulesSections: custom } }), [], NOW);
    expect(b.rules.isDefault).toBe(false);
    expect(b.rules.summary).toBe('House rules');
    expect(b.rules.sections).toEqual([{ heading: 'House rules', blocks: [{ type: 'p', text: 'Be kind' }, { type: 'ul', items: ['A', 'B'] }] }]);
    expect(buildEventBriefing(t({ registrationInfo: { rulesSections: [] } }), [], NOW).rules).toMatchObject({ sections: [], isDefault: false });
    expect(buildEventBriefing(t({ registrationInfo: { rulesSections: 'oops' as never } }), [], NOW).rules.isDefault).toBe(true);
  });

  it('markdown-lite round-trips: default text and custom text', () => {
    const md = rulesToText(DEFAULT_RULES_SECTIONS);
    expect(parseRulesText(md)).toEqual(DEFAULT_RULES_SECTIONS);
    expect(parseRulesText('# H\nIntro\n* one\n- two\n\nTail\n# Next\n* x')).toEqual([
      { heading: 'H', blocks: [{ type: 'p', text: 'Intro' }, { type: 'ul', items: ['one', 'two'] }, { type: 'p', text: 'Tail' }] },
      { heading: 'Next', blocks: [{ type: 'ul', items: ['x'] }] },
    ]);
    expect(parseRulesText('loose line')).toEqual([{ heading: '', blocks: [{ type: 'p', text: 'loose line' }] }]);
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

  it('extra rules: only the organizer\u2019s own notes are kept', () => {
    expect(buildEventBriefing(t(), [], NOW).extraRules).toEqual([]);
    expect(buildEventBriefing(t({ registrationInfo: { extraRules: ['A', ' ', 'B'] } }), [], NOW).extraRules).toEqual(['A', 'B']);
    expect(buildEventBriefing(t({ registrationInfo: { extraRules: [''] } }), [], NOW).extraRules).toEqual([]);
  });
});
