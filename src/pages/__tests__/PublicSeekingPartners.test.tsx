import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicRegistrationPage } from '../PublicRegistrationPage';
import { usePairStore } from '../../stores/pairStore';
import { useRegistrationRequestStore } from '../../stores/registrationRequestStore';
import { useSeekingPartnersStore } from '../../stores/seekingPartnersStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Tournament } from '../../types';

const mocks = vi.hoisted(() => ({
  db: { name: 'database' },
  ref: vi.fn((_db: unknown, path: string) => ({ path })),
  set: vi.fn(),
  update: vi.fn(),
  onValue: vi.fn(),
  off: vi.fn(),
  uuid: vi.fn(),
}));

vi.mock('../../lib/firebase', () => ({ getFirebaseDatabase: vi.fn(() => mocks.db) }));
vi.mock('firebase/database', () => ({
  ref: mocks.ref, set: mocks.set, update: mocks.update, onValue: mocks.onValue, off: mocks.off,
}));
vi.mock('uuid', () => ({ v4: mocks.uuid }));

function makeTournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 'tournament-1', name: 'Spring Cup', date: '2026-05-02', venue: 'Main Hall', numberOfCourts: 3,
    status: 'registration', format: 'pool_to_bracket',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '2026-05-01T10:00:00.000Z', updatedAt: '2026-05-01T10:00:00.000Z', ...overrides,
  };
}

function renderPage(tournament = makeTournament()) {
  useTournamentStore.setState({ tournaments: { [tournament.id]: tournament }, activeTournamentId: null });
  return render(
    <MemoryRouter initialEntries={[`/tournament/${tournament.id}/join`]}>
      <Routes>
        <Route path="/tournament/:id/join" element={<PublicRegistrationPage />} />
      </Routes>
    </MemoryRouter>
  );
}

const partners = {
  'solo-1': { id: 'solo-1', categoryId: 'tournament-1', firstName: 'Anna', note: 'intermediate, evenings' },
  'solo-2': { id: 'solo-2', categoryId: 'tournament-1', firstName: 'Bo' },
};

describe('public "looking for a partner" (page)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.uuid.mockReturnValue('request-1');
    mocks.set.mockResolvedValue(undefined);
  });
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    usePairStore.setState({ pairs: {} });
    useRegistrationRequestStore.setState({ requests: {} });
    useSeekingPartnersStore.getState().reset();
    localStorage.clear();
  });

  it('lists first name, category and note with a Team up action, and nothing private', () => {
    useSeekingPartnersStore.getState().setPartners(partners);
    const { container } = renderPage();
    const section = screen.getByTestId('seeking-partners');
    expect(within(section).getByText('Players looking for a partner')).toBeTruthy();
    expect(within(section).getByText('Anna')).toBeTruthy();
    expect(within(section).getByText('intermediate, evenings')).toBeTruthy();
    expect(within(section).getByText('Bo')).toBeTruthy();
    expect(within(section).getByRole('button', { name: 'Team up with Anna' })).toBeTruthy();
    expect(section.textContent).not.toMatch(/@|\+46|070/);
    expect(container.innerHTML).not.toContain('mailto:');
    expect(container.innerHTML).not.toContain('wa.me');
  });

  it('is hidden when nobody is listed and once registration closes', () => {
    renderPage();
    expect(screen.queryByTestId('seeking-partners')).toBeNull();
    cleanup();
    useSeekingPartnersStore.getState().setPartners(partners);
    renderPage(makeTournament({ registrationDeadlineAt: '2020-01-01T00:00:00.000Z' }));
    expect(screen.queryByTestId('seeking-partners')).toBeNull();
    cleanup();
    renderPage(makeTournament({ status: 'group_stage' }));
    expect(screen.queryByTestId('seeking-partners')).toBeNull();
  });

  it('sends a partner_interest request from the Team up form and confirms without showing the other player\'s contact', async () => {
    useSeekingPartnersStore.getState().setPartners(partners);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Team up with Anna' }));
    const form = screen.getByRole('form', { name: 'Team up with Anna' });
    // Submitting empty shows validation, nothing is sent.
    fireEvent.click(within(form).getByRole('button', { name: /Send request/ }));
    expect(mocks.set).not.toHaveBeenCalled();

    fireEvent.change(within(form).getByLabelText('Your name'), { target: { value: 'Cleo Carlsson' } });
    fireEvent.change(within(form).getByLabelText('Your WhatsApp number'), { target: { value: '072 987 65 43' } });
    fireEvent.change(within(form).getByLabelText('Your email'), { target: { value: 'cleo@example.com' } });
    fireEvent.click(within(form).getByLabelText('Yes'));
    expect(within(form).getByText('Entry fee: 150 SEK per person')).toBeTruthy();
    fireEvent.click(within(form).getByRole('button', { name: /Send request/ }));

    await waitFor(() => expect(screen.getByTestId('team-up-confirmation')).toBeTruthy());
    expect(screen.getByTestId('team-up-confirmation').textContent)
      .toContain('Your request has been sent to the organizer. They will confirm the team and contact you on WhatsApp/email.');
    expect(mocks.set).toHaveBeenCalledTimes(1);
    expect(mocks.set).toHaveBeenCalledWith({ path: 'registrationRequests/tournament-1/request-1' }, expect.objectContaining({
      type: 'partner_interest', targetSoloId: 'solo-1', status: 'pending', paymentStatus: 'paid',
      requester: { name: 'Cleo Carlsson', phone: '+46729876543', email: 'cleo@example.com' },
    }));
    expect(document.body.textContent).not.toMatch(/\+46701/);
  });

  it('shows a friendly error (no crash) when the request cannot be saved', async () => {
    mocks.set.mockRejectedValueOnce(Object.assign(new Error('PERMISSION_DENIED'), { code: 'PERMISSION_DENIED' }));
    useSeekingPartnersStore.getState().setPartners(partners);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Team up with Bo' }));
    const form = screen.getByRole('form', { name: 'Team up with Bo' });
    fireEvent.change(within(form).getByLabelText('Your name'), { target: { value: 'Cleo Carlsson' } });
    fireEvent.change(within(form).getByLabelText('Your WhatsApp number'), { target: { value: '072 987 65 43' } });
    fireEvent.change(within(form).getByLabelText('Your email'), { target: { value: 'cleo@example.com' } });
    fireEvent.click(within(form).getByLabelText('No'));
    fireEvent.click(within(form).getByRole('button', { name: /Send request/ }));
    await waitFor(() => expect(within(form).getByRole('alert').textContent).toContain('Could not submit right now. Please try again later.'));
  });

  it('registers solo with only Player 1, consent unchecked by default, fee per person', async () => {
    renderPage();
    fireEvent.click(screen.getByLabelText("I don't have a partner yet"));
    const form = screen.getByRole('form', { name: 'Registration without a partner' });
    expect(within(form).queryByLabelText('Player 2 name')).toBeNull();
    const consent = within(form).getByRole('checkbox') as HTMLInputElement;
    expect(consent.checked).toBe(false);
    expect(within(form).queryByLabelText(/Short note/)).toBeNull();
    expect(within(form).getByText('Entry fee: 150 SEK per person')).toBeTruthy();

    fireEvent.change(within(form).getByLabelText('Your name'), { target: { value: 'Anna Svensson' } });
    fireEvent.change(within(form).getByLabelText('Your WhatsApp number'), { target: { value: '070 123 45 67' } });
    fireEvent.change(within(form).getByLabelText('Your email'), { target: { value: 'anna@example.com' } });
    fireEvent.click(consent);
    fireEvent.change(within(form).getByLabelText(/Short note/), { target: { value: 'intermediate, evenings' } });
    fireEvent.click(within(form).getByLabelText('No'));
    fireEvent.click(within(form).getByRole('button', { name: /Register without a partner/ }));

    await waitFor(() => expect(screen.getByTestId('solo-confirmation')).toBeTruthy());
    expect(mocks.set).toHaveBeenCalledWith({ path: 'registrationRequests/tournament-1/request-1' }, expect.objectContaining({
      type: 'solo_registration', status: 'pending', teamName: 'Anna Svensson',
      player1: { name: 'Anna Svensson', phone: '+46701234567', email: 'anna@example.com' },
      publicConsent: true, publicNote: 'intermediate, evenings', paymentStatus: 'unpaid',
    }));
    expect(usePairStore.getState().pairs).toEqual({});
  });

  it('requires only Player 1 fields and the paid answer for a solo registration', () => {
    renderPage();
    fireEvent.click(screen.getByLabelText("I don't have a partner yet"));
    const form = screen.getByRole('form', { name: 'Registration without a partner' });
    fireEvent.click(within(form).getByRole('button', { name: /Register without a partner/ }));
    expect(mocks.set).not.toHaveBeenCalled();
    expect(within(form).getByText('Name is required')).toBeTruthy();
    expect(within(form).getByText('Please answer this question')).toBeTruthy();
  });
});
