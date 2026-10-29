import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useGroupStore } from '../../stores/groupStore';
import { useToastStore } from '../../stores/toastStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Tournament } from '../../types';
import { TournamentSetupPage } from '../TournamentSetupPage';

function seed(overrides: Partial<Tournament> = {}) {
  const t: Tournament = {
    id: 't1', name: 'Cup', date: '2026-11-02', venue: 'Hall', numberOfCourts: 2, status: 'registration',
    format: 'pool_to_bracket', eventMode: 'shuttle_smashers',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true, numberOfGroups: 2, knockoutFormat: 'bracket' },
    createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z', ...overrides,
  };
  useTournamentStore.setState({ tournaments: { t1: t }, activeTournamentId: 't1' });
}

/** The form selects have no htmlFor link, so find the <select> next to its visible label. */
function selectByLabel(label: string) {
  return screen.getByText(label).parentElement!.querySelector('select') as HTMLSelectElement;
}

/** A group on the tournament makes its derived status group_stage (phase "play"), so Registration is not default-open. */
function seedGroup() {
  useGroupStore.setState({ groups: { g1: { id: 'g1', tournamentId: 't1', name: 'A', pairIds: [], matchIds: [], createdAt: '2026-10-01T00:00:00.000Z' } } });
}

function renderSetup(path = '/tournament/t1/setup') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path="/tournament/:id/setup" element={<TournamentSetupPage />} /></Routes>
    </MemoryRouter>
  );
}

describe('Advanced Settings: registration', () => {
  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    useGroupStore.setState({ groups: {} });
    useToastStore.setState({ toasts: [] });
    localStorage.clear();
  });

  it('lets the organizer change when registration closes and saves it', () => {
    seed();
    renderSetup();
    expect(screen.getByRole('heading', { name: 'Registration window' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Registration closes'), { target: { value: '2026-10-28T17:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save window' }));
    const saved = useTournamentStore.getState().tournaments.t1.registrationDeadlineAt;
    // 17:00 in Stockholm on 28 Oct 2026 (CET, UTC+1) is 16:00 UTC.
    expect(saved).toBe('2026-10-28T16:00:00.000Z');
  });

  it('offers the review-before-adding setting and the registration page content editor', () => {
    seed();
    renderSetup();
    expect(screen.getByLabelText(/review registrations before adding them/i)).toBeTruthy();
    expect(screen.getAllByText(/registration page content/i).length).toBeGreaterThan(0);
  });

  it('opens Event and (while preparing) Registration by default; other sections stay collapsed but mounted', () => {
    seed();
    renderSetup();
    const expanded = (name: RegExp) => screen.getByRole('button', { name }).getAttribute('aria-expanded');
    expect(expanded(/^Event/)).toBe('true');
    expect(expanded(/^Registration/)).toBe('true');
    expect(expanded(/^Format & rules/)).toBe('false');
    expect(expanded(/^Courts & groups/)).toBe('false');
    // Collapsed content is hidden but still mounted, so unsaved edits are never lost.
    expect((document.getElementById('format-settings-panel') as HTMLElement).hidden).toBe(true);
    expect(selectByLabel('Points per Set')).toBeTruthy();
  });

  it('shows a one-line summary and a saved state on every section header', () => {
    // Pin the clock before the deadline so the "Open" summary does not depend on today's date.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-20T12:00:00.000Z'));
    seed({ registrationDeadlineAt: '2026-10-28T16:00:00.000Z' });
    renderSetup();
    const event = screen.getByRole('button', { name: /^Event/ });
    expect(event.textContent).toMatch(/Saved/);
    expect(event.textContent).toMatch(/Cup/);
    expect(event.textContent).toMatch(/Hall/);
    const registration = screen.getByRole('button', { name: /^Registration/ });
    expect(registration.textContent).toMatch(/Open · closes 28 Oct 17:00 · auto-add on/);
    expect(screen.getByRole('button', { name: /^Format & rules/ }).textContent).toMatch(/21 pts, best of 3/);
    expect(screen.getByRole('button', { name: /^Courts & groups/ }).textContent).toMatch(/2 courts · 2 groups/);
    expect(screen.getByRole('button', { name: /^Template/ }).textContent).toMatch(/Reuse these settings/);
  });

  it('marks a section Unsaved changes after an edit, hints in the sticky bar, and clears it after saving', () => {
    seed();
    renderSetup();
    fireEvent.change(selectByLabel('Points per Set'), { target: { value: '15' } });
    expect(screen.getByRole('button', { name: /^Format & rules/ }).textContent).toMatch(/Unsaved changes/);
    expect(screen.getByTestId('sticky-action-bar').textContent).toMatch(/Unsaved changes in Format & rules/);
    fireEvent.click(screen.getByRole('button', { name: 'Save Settings' }));
    expect(useTournamentStore.getState().tournaments.t1.settings.pointsPerSet).toBe(15);
    expect(screen.getByRole('button', { name: /^Format & rules/ }).textContent).toMatch(/^Format & rulesSaved/);
  });

  it('flags the registration section when the window is edited but not saved, without touching page sections', () => {
    seed();
    renderSetup();
    fireEvent.change(screen.getByLabelText('Registration closes'), { target: { value: '2026-10-28T17:00' } });
    expect(screen.getByRole('button', { name: /^Registration/ }).textContent).toMatch(/Unsaved changes/);
    expect(screen.getByRole('button', { name: /^Event/ }).textContent).not.toMatch(/Unsaved changes/);
    expect(screen.getByTestId('sticky-action-bar').textContent).toMatch(/Save window or Save content/);
    fireEvent.click(screen.getByRole('button', { name: 'Save window' }));
    expect(screen.getByRole('button', { name: /^Registration/ }).textContent).not.toMatch(/Unsaved changes/);
  });

  it('keeps unsaved page edits when the registration window is saved', () => {
    seed();
    renderSetup();
    fireEvent.change(selectByLabel('Points per Set'), { target: { value: '15' } });
    fireEvent.change(screen.getByLabelText('Registration closes'), { target: { value: '2026-10-28T17:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save window' }));
    expect(selectByLabel('Points per Set').value).toBe('15');
  });

  it('deep link setup?section=registration opens Registration (anchor registration-settings) when it would be collapsed', () => {
    seed({ status: 'group_stage' });
    seedGroup();
    renderSetup();
    const header = screen.getByRole('button', { name: /^Registration/ });
    expect(header.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById('registration-settings')).toBeTruthy();
    cleanup();
    renderSetup('/tournament/t1/setup?section=registration');
    const opened = screen.getByRole('button', { name: /^Registration/ });
    expect(opened.getAttribute('aria-expanded')).toBe('true');
    expect((document.getElementById('registration-settings-panel') as HTMLElement).hidden).toBe(false);
    expect(screen.getByRole('heading', { name: 'Registration window' })).toBeTruthy();
  });

  it.each([
    ['format', 'format-settings-panel'],
    ['operations', 'operations-settings-panel'],
  ])('deep link setup?section=%s opens only that section', (section, panelId) => {
    seed();
    renderSetup(`/tournament/t1/setup?section=${section}`);
    expect((document.getElementById(panelId) as HTMLElement).hidden).toBe(false);
  });

  it('opens the Categories section for Tourny Style via ?section=categories', () => {
    seed({
      eventMode: 'tourny_style',
      tournyStyleEnabled: true,
      tournyStyleCategories: [
        { id: 'c1', name: 'Open', isActive: true },
      ] as Tournament['tournyStyleCategories'],
    });
    renderSetup('/tournament/t1/setup?section=categories');
    expect(screen.getByRole('button', { name: /^Categories/ }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.queryByRole('button', { name: /^Format & rules/ })).toBeNull();
  });

  it('uses the form-width container with a single Settings page title', () => {
    seed();
    const { container } = renderSetup();
    expect(container.querySelector('[data-page-width="form"]')).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Settings']);
  });
});
