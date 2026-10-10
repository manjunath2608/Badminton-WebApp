import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EventBriefingPanel, EventWelcome } from '../EventBriefingPanel';
import { buildEventBriefing } from '../../utils/eventBriefing';
import type { Tournament } from '../../types';

function t(overrides: Record<string, unknown> = {}): Tournament {
  return {
    id: 'root', name: 'Shuttle Smashers Tournament 2026', date: '2026-05-02', venue: 'Main Hall', numberOfCourts: 3,
    status: 'registration', format: 'pool_to_bracket',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as unknown as Tournament;
}

afterEach(cleanup);

describe('EventBriefingPanel', () => {
  const cats = [t({ id: 'c1', parentTournamentId: 'root', categoryLabel: "Men's Doubles - Intermediate" })];

  const now = Date.parse('2026-04-01T00:00:00Z');
  const rulesEl = () => screen.getByTestId('briefing-rules') as HTMLDetailsElement;

  it('renders welcome, price and the default Format & rules', () => {
    const b = buildEventBriefing(t({ registrationInfo: { welcomeText: 'See you there' } }), cats, now, { c1: 3 });
    render(<><EventWelcome briefing={b} /><EventBriefingPanel briefing={b} /></>);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome to Shuttle Smashers Tournament 2026');
    expect(screen.getByText('See you there')).toBeTruthy();
    expect(screen.queryByText(/teams registered/)).toBeNull();
    expect(screen.queryByText('Categories open for registration')).toBeNull();
    expect(screen.getByText(/Entry fee and payment/)).toBeTruthy();
    expect(screen.getByText(/Swish to Nadia: \+46 70 771 46 92/)).toBeTruthy();
    const rules = rulesEl();
    expect(within(rules).getByRole('heading', { level: 2 }).textContent).toContain('Format & rules');
    expect(within(rules).getByText('Format, scoring and court rules')).toBeTruthy();
    ['Format', 'Scoring', 'Equipment and Court Rules'].forEach((name) =>
      expect(within(rules).getByRole('heading', { level: 3, name })).toBeTruthy());
    expect(within(rules).getAllByRole('listitem')).toHaveLength(8);
    expect(within(rules).getByText('Top Tier Knockout:').tagName).toBe('STRONG');
    expect(within(rules).getByText('Knockouts (both tiers):').tagName).toBe('STRONG');
    expect(within(rules).getByText('Group Stage').tagName).toBe('P');
    expect(within(rules).getByText(/Shuttles:/).textContent).toContain('\u{1F3F8}');
    expect(rules.textContent).toContain('\u{1F949}');
  });

  it('shows no generated rule text, plate paragraph or duplicate default notes', () => {
    const b = buildEventBriefing(t({ settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true, knockoutSettings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', plateEnabled: true } } }), cats, now);
    render(<EventBriefingPanel briefing={b} />);
    expect(screen.queryByTestId('briefing-plate')).toBeNull();
    expect(screen.queryByText(/Default notes/)).toBeNull();
    expect(screen.queryByText(/Additional notes/)).toBeNull();
    expect(screen.queryByText(/Plate/)).toBeNull();
    expect(rulesEl().textContent).not.toContain('maximum of 30');
  });

  it('is collapsed on narrow screens and open on wide screens', () => {
    const b = buildEventBriefing(t(), cats, now);
    const original = window.matchMedia;
    try {
      window.matchMedia = ((q: string) => ({ matches: false, media: q })) as unknown as typeof window.matchMedia;
      render(<EventBriefingPanel briefing={b} />);
      expect(rulesEl().open).toBe(false);
      cleanup();
      window.matchMedia = ((q: string) => ({ matches: true, media: q })) as unknown as typeof window.matchMedia;
      render(<EventBriefingPanel briefing={b} />);
      expect(rulesEl().open).toBe(true);
    } finally {
      window.matchMedia = original;
    }
  });

  it('renders custom rules, extra notes and organizer payment text', () => {
    const b = buildEventBriefing(t({ registrationInfo: { howToPay: 'Swish 123', extraRules: ['Bring water'], rulesSections: [{ heading: 'Mine', blocks: [{ type: 'p', text: 'Lead: text' }] }] } }), cats, 0);
    render(<EventBriefingPanel briefing={b} />);
    expect(screen.getByText('Swish 123')).toBeTruthy();
    expect(screen.queryByText(/Swish to Nadia/)).toBeNull();
    expect(screen.getByRole('heading', { level: 3, name: 'Mine' })).toBeTruthy();
    expect(screen.getByText('Lead:').tagName).toBe('STRONG');
    expect(screen.getByText('Bring water')).toBeTruthy();
    expect(screen.queryByText('Top Tier Knockout:')).toBeNull();
  });
});
