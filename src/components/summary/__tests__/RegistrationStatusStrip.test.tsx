import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RegistrationStatusStrip } from '../RegistrationStatusStrip';
import { useTournamentStore } from '../../../stores/tournamentStore';
import { authWrapper } from '../../../test/authHarness';
import type { Tournament } from '../../../types';
import type { UserRole } from '../../../types/auth';

const NOW = '2026-10-01T00:00:00.000Z';
const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const past = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

function tournament(id: string, overrides: Partial<Tournament> = {}): Tournament {
  return {
    id, name: id, date: '2026-10-17', venue: 'Hall', numberOfCourts: 2, status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: NOW, updatedAt: NOW, ...overrides,
  } as Tournament;
}

function seed(root: Partial<Tournament> = {}) {
  useTournamentStore.setState({
    tournaments: {
      root: tournament('root', { tournyStyleEnabled: true, childTournamentIds: ['cat-a'], registrationDeadlineAt: future(5), ...root }),
      'cat-a': tournament('cat-a', { parentTournamentId: 'root', categoryId: 'open' }),
    },
  });
}

function renderStrip(role: UserRole | null, props: { tournamentId?: string; showCopyLink?: boolean } = {}) {
  const Wrapper = authWrapper(role);
  return render(
    <MemoryRouter>
      <Wrapper><RegistrationStatusStrip tournamentId={props.tournamentId ?? 'root'} showCopyLink={props.showCopyLink} /></Wrapper>
    </MemoryRouter>,
  );
}

beforeEach(() => seed());
afterEach(() => {
  cleanup();
  useTournamentStore.setState({ tournaments: {} });
});

describe('RegistrationStatusStrip: status text', () => {
  it('open with a deadline: "Open · closes ..." plus the auto-add note', () => {
    renderStrip('owner');
    expect(screen.getByText('Registration')).toBeTruthy();
    const value = screen.getByText(/^Open · closes /);
    expect(value.textContent).toContain('new sign-ups added automatically');
  });

  it('says the organizer reviews each sign-up when auto-add is off', () => {
    seed({ autoAcceptRegistrations: false });
    renderStrip('owner');
    expect(screen.getByText(/you review each sign-up/)).toBeTruthy();
    expect(screen.queryByText(/added automatically/)).toBeNull();
  });

  it('before the window opens: "Opens ..."', () => {
    seed({ registrationOpensAt: future(2), registrationDeadlineAt: future(9) });
    renderStrip('owner');
    expect(screen.getByText(/^Opens /)).toBeTruthy();
  });

  it('after the deadline or once the event moved on: "Closed"', () => {
    seed({ registrationDeadlineAt: past(1) });
    renderStrip('owner');
    expect(screen.getByText('Closed')).toBeTruthy();
    cleanup();
    seed({ status: 'group_stage', registrationDeadlineAt: future(5) });
    renderStrip('owner');
    expect(screen.getByText('Closed')).toBeTruthy();
  });

  it('no window configured: "Not set" (needs attention)', () => {
    seed({ registrationDeadlineAt: undefined });
    renderStrip('owner');
    expect(screen.getByText(/^Not set/)).toBeTruthy();
    expect((document.querySelector('[data-status]') as HTMLElement).getAttribute('data-status')).toBe('attention');
  });

  it('resolves the ROOT event when given a category id', () => {
    renderStrip('owner', { tournamentId: 'cat-a' });
    expect(screen.getByText(/^Open · closes /)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Edit' }).getAttribute('href')).toBe('/tournament/root/setup?section=registration');
  });

  it('renders nothing for an unknown tournament', () => {
    const { container } = renderStrip('owner', { tournamentId: 'missing' });
    expect(container.querySelector('[data-status]')).toBeNull();
    expect(screen.queryByText('Registration')).toBeNull();
  });
});

describe('RegistrationStatusStrip: Edit link role gating', () => {
  it.each<UserRole>(['owner', 'admin'])('%s sees the Edit link to Settings > Registration', (role) => {
    renderStrip(role);
    const edit = screen.getByRole('link', { name: 'Edit' });
    expect(edit.getAttribute('href')).toBe('/tournament/root/setup?section=registration');
    expect(edit.className).toContain('min-h-10');
  });

  it.each<UserRole | null>(['editor', 'scorekeeper', 'viewer', null])('%s sees the strip but NO Edit link', (role) => {
    renderStrip(role);
    expect(screen.getByText('Registration')).toBeTruthy();
    expect(screen.getByText(/^Open · closes /)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('RegistrationStatusStrip: copy link', () => {
  it('is hidden unless showCopyLink is set', () => {
    renderStrip('owner');
    expect(screen.queryByRole('button', { name: 'Copy registration link' })).toBeNull();
  });

  it.each<UserRole>(['owner', 'admin', 'editor'])('%s gets a copy button that copies the public registration link', async (role) => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    renderStrip(role, { showCopyLink: true });
    fireEvent.click(screen.getByRole('button', { name: 'Copy registration link' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(String(writeText.mock.calls[0][0])).toContain('#/tournament/root/join');
  });

  it('editor sees the copy button but still no Edit link', () => {
    renderStrip('editor', { showCopyLink: true });
    expect(screen.getByRole('button', { name: 'Copy registration link' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
  });

  it.each<UserRole | null>(['scorekeeper', 'viewer', null])('%s never gets a copy button', (role) => {
    renderStrip(role, { showCopyLink: true });
    expect(screen.queryByRole('button', { name: 'Copy registration link' })).toBeNull();
  });
});
