import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePairStore } from '../pairStore';
import { useTournamentStore } from '../tournamentStore';
import { useRegistrationRequestStore } from '../registrationRequestStore';
import { useSeekingPartnersStore } from '../seekingPartnersStore';
import type { Tournament } from '../../types';
import type { SoloRegistrationRequest } from '../../types/registrationRequest';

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

const store = () => useRegistrationRequestStore.getState();
let idCounter = 0;

const validSolo = {
  tournamentId: 'cat-1',
  player: { name: ' Anna  Svensson ', whatsapp: '070-123 45 67', email: ' Anna@Example.COM ' },
  paymentStatus: 'unpaid' as const,
  publicConsent: true,
  publicNote: ' intermediate,  evenings ',
};
const validInterest = {
  tournamentId: 'cat-1',
  targetSoloId: 'solo-target',
  requester: { name: 'Bo Berg', whatsapp: '072 987 65 43', email: 'bo@example.com' },
  paymentStatus: 'paid' as const,
};

function category(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 'cat-1', name: 'Open', parentTournamentId: 'root', categoryLabel: 'Open', status: 'registration',
    date: '2026-05-02', venue: 'Hall', numberOfCourts: 1,
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as Tournament;
}

describe('solo registration and partner interest (store)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    idCounter = 0;
    mocks.uuid.mockImplementation(() => `req-${++idCounter}`);
    mocks.set.mockResolvedValue(undefined);
    mocks.update.mockResolvedValue(undefined);
    useRegistrationRequestStore.setState({ requests: {}, loadedTournamentIds: {} });
    usePairStore.setState({ pairs: {} });
    useTournamentStore.setState({ tournaments: {} });
    useSeekingPartnersStore.getState().reset();
  });
  afterEach(() => {
    useTournamentStore.setState({ tournaments: {} });
    useSeekingPartnersStore.getState().reset();
  });

  describe('submitSoloRegistrationRequest', () => {
    it('stores a pending solo request with only Player 1, normalised, with consent and note', async () => {
      const result = await store().submitSoloRegistrationRequest(validSolo);
      expect(result).toEqual({ ok: true, id: 'req-1' });
      expect(mocks.set).toHaveBeenCalledWith({ path: 'registrationRequests/cat-1/req-1' }, expect.objectContaining({
        id: 'req-1', tournamentId: 'cat-1', type: 'solo_registration', status: 'pending',
        teamName: 'Anna Svensson',
        player1: { name: 'Anna Svensson', phone: '+46701234567', email: 'anna@example.com' },
        requester: { name: 'Anna Svensson', phone: '+46701234567', email: 'anna@example.com' },
        paymentStatus: 'unpaid', publicConsent: true, publicNote: 'intermediate, evenings',
      }));
      const written = mocks.set.mock.calls[0][1] as Record<string, unknown>;
      expect(written.player2).toBeUndefined();
      expect(usePairStore.getState().pairs).toEqual({}); // never a team
      expect(store().requests['req-1'].type).toBe('solo_registration');
    });

    it('defaults to no public listing: without consent the note is not stored at all', async () => {
      await store().submitSoloRegistrationRequest({ ...validSolo, publicConsent: false });
      const written = mocks.set.mock.calls[0][1] as SoloRegistrationRequest;
      expect(written.publicConsent).toBe(false);
      expect(written.publicNote).toBeUndefined();
      await store().submitSoloRegistrationRequest({ ...validSolo, player: { ...validSolo.player, whatsapp: '073 000 00 01', email: 'x@example.com' }, publicConsent: undefined });
      expect((mocks.set.mock.calls[1][1] as SoloRegistrationRequest).publicConsent).toBe(false);
    });

    it.each([
      ['missing name', { player: { ...validSolo.player, name: ' ' } }, 'Name is required'],
      ['missing WhatsApp', { player: { ...validSolo.player, whatsapp: '' } }, 'WhatsApp number is required'],
      ['landline', { player: { ...validSolo.player, whatsapp: '08 123 456 78' } }, 'That looks like a landline. WhatsApp needs a mobile number (07X…), or use + and the country code for another country'],
      ['bad email', { player: { ...validSolo.player, email: 'nope' } }, 'Enter a valid email address, e.g. name@example.com'],
      ['no payment answer', { paymentStatus: undefined }, 'Please tell us whether you have paid the registration fee'],
      ['no category', { tournamentId: ' ' }, 'Please choose a category'],
      ['note too long', { publicNote: 'x'.repeat(81) }, 'Keep the note under 80 characters'],
      ['note with a phone number', { publicNote: 'call 070 123 45 67' }, 'Do not put phone numbers, emails or links in the public note'],
      ['note with an email', { publicNote: 'me@example.com' }, 'Do not put phone numbers, emails or links in the public note'],
    ])('rejects %s without writing', async (_name, overrides, error) => {
      expect(await store().submitSoloRegistrationRequest({ ...validSolo, ...overrides } as typeof validSolo)).toEqual({ ok: false, error });
      expect(mocks.set).not.toHaveBeenCalled();
    });

    describe('public partner listing written by the visitor', () => {
      const publicWrites = () => mocks.set.mock.calls.filter(([r]) => String((r as { path: string }).path).startsWith('publicTournaments/'));
      beforeEach(() => {
        useTournamentStore.setState({ tournaments: {
          root: { ...category({ id: 'root' }), parentTournamentId: undefined, tournyStyleEnabled: true, childTournamentIds: ['cat-1'] },
          'cat-1': category(),
        } });
      });

      it('writes only id, category, first name and note under the parent event id, after the request', async () => {
        expect(await store().submitSoloRegistrationRequest(validSolo)).toEqual({ ok: true, id: 'req-1' });
        await vi.waitFor(() => expect(publicWrites()).toHaveLength(1));
        expect(mocks.set.mock.calls[0][0]).toEqual({ path: 'registrationRequests/cat-1/req-1' });
        expect(publicWrites()[0]).toEqual([
          { path: 'publicTournaments/root/seekingPartners/req-1' },
          { id: 'req-1', categoryId: 'cat-1', firstName: 'Anna', note: 'intermediate, evenings' },
        ]);
        const json = JSON.stringify(publicWrites()[0][1]);
        for (const secret of ['Svensson', '+46701234567', '0701234567', 'anna@example.com', 'phone', 'email', 'paymentStatus']) {
          expect(json).not.toContain(secret);
        }
      });

      it('does not write without consent, nor when the request itself fails', async () => {
        await store().submitSoloRegistrationRequest({ ...validSolo, publicConsent: false });
        mocks.set.mockRejectedValueOnce(new Error('denied'));
        const failed = await store().submitSoloRegistrationRequest({ ...validSolo, player: { ...validSolo.player, whatsapp: '073 000 00 01', email: 'x@example.com' } });
        expect(failed.ok).toBe(false);
        await Promise.resolve();
        expect(publicWrites()).toHaveLength(0);
      });

      it('does not guess the snapshot when the tournament is unknown to this client', async () => {
        useTournamentStore.setState({ tournaments: {} });
        expect((await store().submitSoloRegistrationRequest(validSolo)).ok).toBe(true);
        await Promise.resolve();
        expect(publicWrites()).toHaveLength(0);
      });

      it('never fails the registration when the public write is rejected', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        mocks.set.mockImplementation((r: { path: string }) =>
          r.path.startsWith('publicTournaments/') ? Promise.reject(new Error('PERMISSION_DENIED')) : Promise.resolve());
        expect(await store().submitSoloRegistrationRequest(validSolo)).toEqual({ ok: true, id: 'req-1' });
        await vi.waitFor(() => expect(warn).toHaveBeenCalled());
        expect(store().requests['req-1']).toBeDefined();
        warn.mockRestore();
      });
    });

    it('rejects the parent event of a category-style tournament', async () => {
      useTournamentStore.setState({ tournaments: { root: { ...category({ id: 'root' }), parentTournamentId: undefined, tournyStyleEnabled: true, childTournamentIds: ['cat-1'] } } });
      expect(await store().submitSoloRegistrationRequest({ ...validSolo, tournamentId: 'root' })).toEqual({ ok: false, error: 'Please choose a category' });
    });

    it('is rejected when the registration window is closed (deadline passed or category started)', async () => {
      useTournamentStore.setState({ tournaments: {
        root: { ...category({ id: 'root' }), parentTournamentId: undefined, registrationDeadlineAt: '2020-01-01T00:00:00.000Z' },
        'cat-1': category(),
      } });
      expect(await store().submitSoloRegistrationRequest(validSolo)).toEqual({ ok: false, error: 'Registration has closed.' });
      useTournamentStore.setState({ tournaments: { 'cat-1': category({ status: 'group_stage' }) } });
      expect((await store().submitSoloRegistrationRequest(validSolo)).ok).toBe(false);
      expect(mocks.set).not.toHaveBeenCalled();
    });

    it('blocks a second solo with the same phone or email in the same category, allows another category', async () => {
      expect((await store().submitSoloRegistrationRequest(validSolo)).ok).toBe(true);
      const samePhone = { ...validSolo, player: { ...validSolo.player, name: 'Other', email: 'other@example.com' } };
      expect(await store().submitSoloRegistrationRequest(samePhone)).toMatchObject({ ok: false, error: expect.stringContaining('Contact the organizer') });
      const sameEmail = { ...validSolo, player: { ...validSolo.player, name: 'Other', whatsapp: '073 000 00 09' } };
      expect((await store().submitSoloRegistrationRequest(sameEmail)).ok).toBe(false);
      expect(mocks.set).toHaveBeenCalledTimes(1);
      expect((await store().submitSoloRegistrationRequest({ ...validSolo, tournamentId: 'cat-2' })).ok).toBe(true);
    });

    it('ignores rejected solo requests when checking duplicates (a removed player may register again)', async () => {
      await store().submitSoloRegistrationRequest(validSolo);
      useRegistrationRequestStore.setState((s) => ({ requests: { 'req-1': { ...s.requests['req-1'], status: 'rejected' } } }));
      expect((await store().submitSoloRegistrationRequest(validSolo)).ok).toBe(true);
    });

    it('blocks a person who is already in a team in that category (request or active pair)', async () => {
      usePairStore.setState({ pairs: { p: {
        id: 'p', teamName: 'Anna / Zed', tournamentId: 'cat-1', isActive: true, createdAt: '',
        player1: { id: 'a', name: 'Anna', phone: '+46701234567' }, player2: { id: 'b', name: 'Zed' },
      } } });
      expect(await store().submitSoloRegistrationRequest(validSolo)).toMatchObject({ ok: false, error: expect.stringContaining('already registered in a team') });
      usePairStore.setState({ pairs: {} });
      useRegistrationRequestStore.setState({ requests: { t: {
        id: 't', tournamentId: 'cat-1', type: 'team_registration', status: 'pending', teamName: 'A / B',
        player1: { name: 'A', phone: '+46701234567', email: 'a@x.se' }, player2: { name: 'B', phone: '+46700000009', email: 'b@x.se' },
        requester: { name: 'A', phone: '+46701234567', email: 'a@x.se' }, createdAt: '', updatedAt: '',
      } } });
      expect(await store().submitSoloRegistrationRequest(validSolo)).toMatchObject({ ok: false });
      expect(mocks.set).not.toHaveBeenCalled();
    });

    it('blocks a team registration by someone already waiting as a solo in that category', async () => {
      await store().submitSoloRegistrationRequest(validSolo);
      const team = await store().submitTeamRegistrationRequest({
        tournamentId: 'cat-1',
        player1: { name: 'Anna Svensson', whatsapp: '070 123 45 67', email: 'new@example.com' },
        player2: { name: 'Zed', whatsapp: '073 111 11 11', email: 'zed@example.com' },
        paymentStatus: 'unpaid',
      });
      expect(team).toMatchObject({ ok: false, error: expect.stringContaining('looking for a partner') });
      expect(mocks.set).toHaveBeenCalledTimes(1);
    });

    it('ignores a double submit while the first write is in flight', async () => {
      let release: () => void = () => {};
      mocks.set.mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve; }));
      const first = store().submitSoloRegistrationRequest(validSolo);
      const second = await store().submitSoloRegistrationRequest(validSolo);
      expect(second.ok).toBe(false);
      release();
      expect((await first).ok).toBe(true);
      expect(mocks.set).toHaveBeenCalledTimes(1);
    });

    it('shows a friendly message (no crash, no retry) when the new database rules are not deployed', async () => {
      mocks.set.mockRejectedValueOnce(Object.assign(new Error('PERMISSION_DENIED: Permission denied'), { code: 'PERMISSION_DENIED' }));
      const result = await store().submitSoloRegistrationRequest(validSolo);
      expect(result).toEqual({ ok: false, error: 'Could not submit right now. Please try again later.' });
      expect(mocks.set).toHaveBeenCalledTimes(1);
      expect(Object.keys(store().requests)).toHaveLength(0);
    });

    it('says so when the browser is offline and does not write', async () => {
      const spy = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
      const result = await store().submitSoloRegistrationRequest(validSolo);
      spy.mockRestore();
      expect(result).toMatchObject({ ok: false, error: expect.stringContaining('offline') });
      expect(mocks.set).not.toHaveBeenCalled();
    });
  });

  describe('submitPartnerInterestRequest', () => {
    it('stores a pending partner_interest aimed at the listed player', async () => {
      const result = await store().submitPartnerInterestRequest(validInterest);
      expect(result.ok).toBe(true);
      expect(mocks.set).toHaveBeenCalledWith({ path: 'registrationRequests/cat-1/req-1' }, expect.objectContaining({
        type: 'partner_interest', status: 'pending', targetSoloId: 'solo-target', teamName: 'Bo Berg',
        requester: { name: 'Bo Berg', phone: '+46729876543', email: 'bo@example.com' }, paymentStatus: 'paid',
      }));
    });

    it.each([
      ['no target', { targetSoloId: '' }, 'Choose the player you want to team up with'],
      ['bad phone', { requester: { ...validInterest.requester, whatsapp: '123' } }, 'Start a Swedish number with 07'],
      ['no payment', { paymentStatus: undefined }, 'Please tell us whether you have paid the registration fee'],
    ])('rejects %s', async (_n, overrides, fragment) => {
      const result = await store().submitPartnerInterestRequest({ ...validInterest, ...overrides } as typeof validInterest);
      expect(result).toMatchObject({ ok: false, error: expect.stringContaining(fragment) });
      expect(mocks.set).not.toHaveBeenCalled();
    });

    it('checks the target against the public list: unknown after load, or another category', async () => {
      useSeekingPartnersStore.getState().setPartners({ 'solo-target': { id: 'solo-target', categoryId: 'cat-2', firstName: 'Anna' } });
      expect(await store().submitPartnerInterestRequest(validInterest)).toMatchObject({ ok: false, error: expect.stringContaining('same category') });
      useSeekingPartnersStore.getState().setPartners({});
      expect(await store().submitPartnerInterestRequest(validInterest)).toEqual({ ok: false, error: 'This player is no longer looking for a partner' });
      useSeekingPartnersStore.getState().setPartners({ 'solo-target': { id: 'solo-target', categoryId: 'cat-1', firstName: 'Anna' } });
      expect((await store().submitPartnerInterestRequest(validInterest)).ok).toBe(true);
    });

    it('refuses a target that this (organizer) client sees as paired or removed', async () => {
      useRegistrationRequestStore.setState({ requests: { 'solo-target': {
        id: 'solo-target', tournamentId: 'cat-1', type: 'solo_registration', status: 'approved', teamName: 'Anna',
        player1: { name: 'Anna', phone: '+46701111111' }, requester: { name: 'Anna', phone: '+46701111111' },
        publicConsent: true, pairedPairId: 'x', createdAt: '', updatedAt: '',
      } } });
      expect(await store().submitPartnerInterestRequest(validInterest)).toEqual({ ok: false, error: 'This player is no longer looking for a partner' });
    });

    it('rate-limits by duplicate: same phone/email already pending for that target', async () => {
      expect((await store().submitPartnerInterestRequest(validInterest)).ok).toBe(true);
      expect(await store().submitPartnerInterestRequest(validInterest)).toMatchObject({ ok: false, error: expect.stringContaining('already sent a request') });
      const sameEmail = { ...validInterest, requester: { ...validInterest.requester, whatsapp: '073 000 00 03' } };
      expect((await store().submitPartnerInterestRequest(sameEmail)).ok).toBe(false);
      // A different target is fine.
      expect((await store().submitPartnerInterestRequest({ ...validInterest, targetSoloId: 'solo-other' })).ok).toBe(true);
    });

    it('is rejected when the registration window is closed', async () => {
      useTournamentStore.setState({ tournaments: { 'cat-1': category({ status: 'knockout' }) } });
      expect((await store().submitPartnerInterestRequest(validInterest)).ok).toBe(false);
      expect(mocks.set).not.toHaveBeenCalled();
    });

    it('degrades gracefully when rules are not deployed', async () => {
      mocks.set.mockRejectedValueOnce(Object.assign(new Error('PERMISSION_DENIED'), { code: 'PERMISSION_DENIED' }));
      expect(await store().submitPartnerInterestRequest(validInterest)).toEqual({ ok: false, error: 'Could not submit right now. Please try again later.' });
    });
  });

  describe('organizer actions', () => {
    it('markRequestPaired writes approved + pairedPairId and updates local state', async () => {
      await store().submitSoloRegistrationRequest(validSolo);
      const result = await store().markRequestPaired('cat-1', 'req-1', 'solo-a_b', 'org');
      expect(result).toEqual({ ok: true });
      expect(mocks.update).toHaveBeenCalledWith({ path: 'registrationRequests/cat-1/req-1' }, expect.objectContaining({ status: 'approved', pairedPairId: 'solo-a_b', resolvedBy: 'org' }));
      expect(store().requests['req-1']).toMatchObject({ status: 'approved', pairedPairId: 'solo-a_b' });
    });

    it('moveSoloToCategory only sets categoryId (request keeps its path) and refuses paired or removed players', async () => {
      await store().submitSoloRegistrationRequest(validSolo);
      expect(await store().moveSoloToCategory('cat-1', 'req-1', 'cat-2')).toEqual({ ok: true });
      expect(mocks.update).toHaveBeenCalledWith({ path: 'registrationRequests/cat-1/req-1' }, expect.objectContaining({ categoryId: 'cat-2' }));
      expect(store().requests['req-1']).toMatchObject({ tournamentId: 'cat-1', categoryId: 'cat-2' });
      await store().markRequestPaired('cat-1', 'req-1', 'p', 'org');
      expect(await store().moveSoloToCategory('cat-1', 'req-1', 'cat-3')).toMatchObject({ ok: false });
    });

    it('removal goes through reject with a reason', async () => {
      await store().submitSoloRegistrationRequest(validSolo);
      await store().rejectRegistrationRequest('cat-1', 'req-1', 'org', 'Withdrew');
      expect(store().requests['req-1']).toMatchObject({ status: 'rejected', rejectionReason: 'Withdrew' });
    });

    it('tracks which tournaments have loaded requests (publisher safety)', () => {
      store().setRequestsForTournament('cat-1', {});
      expect(store().loadedTournamentIds).toEqual({ 'cat-1': true });
    });
  });
});
