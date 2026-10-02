import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RegistrationWindowEditor } from '../RegistrationWindowEditor';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Tournament } from '../../types';

function tournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 't1', name: 'Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as Tournament;
}

describe('RegistrationWindowEditor auto-add setting', () => {
  beforeEach(() => {
    useTournamentStore.setState({ tournaments: { t1: tournament() } });
  });
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {} });
  });

  it('shows "Review registrations" OFF by default (auto-add on) and stores the inverse on the same field', () => {
    render(<RegistrationWindowEditor tournamentId="t1" />);
    const checkbox = screen.getByLabelText(/Review registrations before adding them/i) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    expect(screen.getByText(/choose the category when you approve/i)).toBeTruthy();

    fireEvent.click(checkbox);
    expect(useTournamentStore.getState().tournaments.t1.autoAcceptRegistrations).toBe(false);
    expect(checkbox.checked).toBe(true);

    fireEvent.click(checkbox);
    expect(useTournamentStore.getState().tournaments.t1.autoAcceptRegistrations).toBe(true);
    expect(checkbox.checked).toBe(false);
  });

  it('reads an existing autoAcceptRegistrations=false as review ON', () => {
    useTournamentStore.setState({ tournaments: { t1: tournament({ autoAcceptRegistrations: false }) } });
    render(<RegistrationWindowEditor tournamentId="t1" />);
    expect((screen.getByLabelText(/Review registrations before adding them/i) as HTMLInputElement).checked).toBe(true);
  });
});
