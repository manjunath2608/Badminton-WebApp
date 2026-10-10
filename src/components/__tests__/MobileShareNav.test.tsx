import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BottomNav } from '../BottomNav';
import { ToastContainer } from '../common/Toast';
import { useTournamentStore } from '../../stores/tournamentStore';
import { useToastStore } from '../../stores/toastStore';
import { buildPublicLinks, getPublicRootTournamentId, shareOrCopyLink } from '../../utils/shareLinks';
import type { Tournament } from '../../types';

function makeTournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 'parent-1',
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

function renderNav(tournamentId: string) {
  return render(
    <MemoryRouter initialEntries={[`/tournament/${tournamentId}/dashboard`]}>
      <Routes>
        <Route path="/tournament/:id/*" element={<BottomNav />} />
      </Routes>
      <ToastContainer />
    </MemoryRouter>,
  );
}

function setTournaments() {
  const parent = makeTournament();
  const child = makeTournament({ id: 'child-1', name: 'Spring Cup - MD', parentTournamentId: 'parent-1', categoryId: 'md' });
  useTournamentStore.setState({ tournaments: { [parent.id]: parent, [child.id]: child } });
}

const origin = window.location.origin + window.location.pathname;

describe('mobile share and spectator navigation', () => {
  beforeEach(() => {
    setTournaments();
    useToastStore.setState({ toasts: [] });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });

  it('exposes spectator, share, registration and print entries in the More sheet (2 taps)', () => {
    renderNav('parent-1');
    fireEvent.click(screen.getByRole('button', { name: /more/i }));

    const spectator = screen.getByRole('link', { name: /open spectator view/i });
    expect(spectator.getAttribute('href')).toBe(`${origin}#/tournament/parent-1/follow`);
    expect(screen.getByRole('link', { name: /print bracket/i }).getAttribute('href')).toBe(`${origin}#/tournament/parent-1/print`);
    expect(screen.getByRole('button', { name: /share & qr codes/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /copy registration link/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /copy spectator link/i })).toBeTruthy();
  });

  it('points category child tournaments at the parent event', () => {
    renderNav('child-1');
    fireEvent.click(screen.getByRole('button', { name: /more/i }));
    expect(screen.getByRole('link', { name: /open spectator view/i }).getAttribute('href')).toBe(`${origin}#/tournament/parent-1/follow`);
  });

  it('copies the registration link with the clipboard API and toasts', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
    renderNav('child-1');
    fireEvent.click(screen.getByRole('button', { name: /more/i }));
    fireEvent.click(screen.getByRole('button', { name: /copy registration link/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${origin}#/tournament/parent-1/join`));
    await waitFor(() => expect(screen.getByText('Registration link copied')).toBeTruthy());
  });

  it('falls back to execCommand when the clipboard API is unavailable', async () => {
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: undefined }));
    const exec = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, 'execCommand', { value: exec, configurable: true });
    renderNav('parent-1');
    fireEvent.click(screen.getByRole('button', { name: /more/i }));
    fireEvent.click(screen.getByRole('button', { name: /copy spectator link/i }));
    await waitFor(() => expect(screen.getByText('Spectator link copied')).toBeTruthy());
    expect(exec).toHaveBeenCalledWith('copy');
  });

  it('shows an error toast when copying is impossible', async () => {
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: undefined }));
    Object.defineProperty(document, 'execCommand', { value: vi.fn().mockReturnValue(false), configurable: true });
    renderNav('parent-1');
    fireEvent.click(screen.getByRole('button', { name: /more/i }));
    fireEvent.click(screen.getByRole('button', { name: /copy spectator link/i }));
    await waitFor(() => expect(screen.getByText('Could not copy link')).toBeTruthy());
  });

  it('uses navigator.share when available', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    renderNav('child-1');
    fireEvent.click(screen.getByRole('button', { name: /more/i }));
    fireEvent.click(screen.getByRole('button', { name: /share link/i }));
    await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: `${origin}#/tournament/parent-1/follow`, title: 'Spring Cup' })));
  });
});

describe('shareLinks utils', () => {
  it('resolves the root event and builds HashRouter links', () => {
    const parent = makeTournament();
    const child = makeTournament({ id: 'c', parentTournamentId: 'parent-1' });
    expect(getPublicRootTournamentId({ 'parent-1': parent, c: child }, 'c')).toBe('parent-1');
    expect(getPublicRootTournamentId({ 'parent-1': parent }, 'parent-1')).toBe('parent-1');
    expect(buildPublicLinks('p 1', 'https://x.app/base/')).toEqual({
      follow: 'https://x.app/base/#/tournament/p%201/follow',
      join: 'https://x.app/base/#/tournament/p%201/join',
      print: 'https://x.app/base/#/tournament/p%201/print',
    });
  });

  it('treats a cancelled native share as cancelled, not copied', async () => {
    Object.defineProperty(navigator, 'share', {
      value: vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' })),
      configurable: true,
    });
    expect(await shareOrCopyLink({ url: 'u', title: 't' })).toBe('cancelled');
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });
});
