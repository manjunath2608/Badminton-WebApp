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

  it('renders welcome, categories, price, collapsed rules and default notes', () => {
    const b = buildEventBriefing(t({ registrationInfo: { welcomeText: 'See you there' } }), cats, Date.parse('2026-04-01T00:00:00Z'), { c1: 3 });
    render(<><EventWelcome briefing={b} /><EventBriefingPanel briefing={b} /></>);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome to Shuttle Smashers Tournament 2026');
    expect(screen.getByText('See you there')).toBeTruthy();
    expect(screen.getByRole('heading', { name: "Men's Doubles - Intermediate" })).toBeTruthy();
    expect(screen.getByText(/3 teams registered/)).toBeTruthy();
    expect(screen.getByText(/per team \(.*150.*SEK per person\)/)).toBeTruthy();
    expect(screen.getByText(/Swish to Nadia: \+46 70 771 46 92/)).toBeTruthy();
    const rules = screen.getByTestId('event-briefing').querySelector('details') as HTMLDetailsElement;
    expect(rules.open).toBe(false);
    expect(within(rules).getByText(/Default notes/)).toBeTruthy();
    expect(screen.queryByTestId('briefing-plate')).toBeNull();
  });

  it('shows the plate block when enabled and organizer payment text when set', () => {
    const b = buildEventBriefing(t({ settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true, knockoutSettings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', plateEnabled: true } }, registrationInfo: { howToPay: 'Swish 123' } }), cats, 0);
    render(<EventBriefingPanel briefing={b} />);
    expect(screen.getByTestId('briefing-plate').textContent).toContain('Plate champion');
    expect(screen.getByText('Swish 123')).toBeTruthy();
    expect(screen.queryByText(/Swish to Nadia/)).toBeNull();
  });
});
