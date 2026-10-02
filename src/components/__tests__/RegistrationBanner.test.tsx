import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RegistrationBanner } from '../RegistrationBanner';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Tournament } from '../../types';

function makeTournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 't1',
    name: 'Spring Cup',
    date: '2026-05-02',
    venue: 'Main Hall',
    numberOfCourts: 2,
    status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function renderBanner(tournament: Tournament) {
  useTournamentStore.setState({ tournaments: { [tournament.id]: tournament } });
  return render(
    <MemoryRouter>
      <RegistrationBanner tournament={tournament} />
    </MemoryRouter>
  );
}

describe('RegistrationBanner', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-01T10:00:00.000Z'));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    useTournamentStore.setState({ tournaments: {} });
  });

  it('shows the register entry with a link to the public form while open', () => {
    renderBanner(makeTournament({ registrationDeadlineAt: '2026-04-20T10:00:00.000Z' }));
    const link = screen.getByRole('link', { name: /Register your team/ });
    expect(link.getAttribute('href')).toBe('/tournament/t1/join');
    expect(document.querySelector('[data-stage="calm"]')).not.toBeNull();
    expect(screen.getByTestId('registration-countdown').textContent).toBe('Closes in 19d 0h');
  });

  it('links category tournaments to their parent registration form', () => {
    renderBanner(makeTournament({ id: 'cat', parentTournamentId: 'root' }));
    expect(screen.getByRole('link', { name: /Register your team/ }).getAttribute('href')).toBe('/tournament/root/join');
  });

  it('escalates through the urgency stages as the deadline approaches', () => {
    renderBanner(makeTournament({ registrationDeadlineAt: '2026-04-01T15:12:00.000Z' }));
    expect(document.querySelector('.reg-banner')?.getAttribute('data-stage')).toBe('imminent');
    expect(screen.getByTestId('registration-countdown').textContent).toBe('Closes in 5h 12m');

    act(() => { vi.setSystemTime(new Date('2026-04-01T14:30:00.000Z')); vi.advanceTimersByTime(15_000); });
    expect(document.querySelector('.reg-banner')?.getAttribute('data-stage')).toBe('urgent');
    expect(screen.getByTestId('registration-countdown').textContent).toMatch(/^Closes in \d\d:\d\d$/);
  });

  it('flips to a static closed state when the deadline passes on an open page', () => {
    renderBanner(makeTournament({ registrationDeadlineAt: '2026-04-01T10:00:30.000Z' }));
    expect(screen.queryByRole('link', { name: /Register your team/ })).not.toBeNull();

    act(() => { vi.setSystemTime(new Date('2026-04-01T10:00:31.000Z')); vi.advanceTimersByTime(31_000); });

    expect(screen.queryByRole('link', { name: /Register your team/ })).toBeNull();
    expect(screen.getByText('Registration closed')).toBeTruthy();
    expect(document.querySelector('.reg-pulse')).toBeNull();
    expect(document.querySelector('.reg-banner')?.getAttribute('data-stage')).toBe('closed');
  });

  it('shows an opening notice before opensAt and no CTA', () => {
    renderBanner(makeTournament({ registrationOpensAt: '2026-04-10T10:00:00.000Z' }));
    expect(screen.getByText('Registration opens soon')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Register your team/ })).toBeNull();
  });

  it('renders nothing once the event is past registration and no window was configured', () => {
    const { container } = renderBanner(makeTournament({ status: 'group_stage' }));
    expect(container.firstChild).toBeNull();
  });
});
