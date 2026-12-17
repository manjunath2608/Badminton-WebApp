import { afterEach, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';
import type { IncomingMessage, ServerResponse } from 'node:http';
import weeklyStart from '../../api/weekly-start';
import { clearManagerStart, managerStart, readLandingProfile } from './weeklyStart';

const profile = { uid: 'test', role: 'admin', isOwner: true };
const book = { ledger: { history: { a: { name: 'Private' } } }, statuses: { a: {} } };
const data = { '/weeklyAccess/public.json': null, '/weeklyClub.json': { members: {}, sessions: {} }, '/weeklyVenueAccess.json': {},
  '/weeklyMoney/statuses.json': book.statuses, '/users/test.json': profile, '/weeklyMoney.json': book };
const user = { uid: 'test', getIdToken: async () => 'test-token' } as User;

async function run(method: string, overrides: Record<string, unknown> = {}) {
  const paths: Record<string, unknown> = { ...data, ...overrides };
  const calls: URL[] = [];
  vi.stubEnv('VITE_FIREBASE_DATABASE_URL', 'https://example.test/');
  vi.stubGlobal('fetch', async (url: URL) => {
    calls.push(url);
    return paths[url.pathname] === undefined ? new Response(null, { status: 403 }) : Response.json(paths[url.pathname]);
  });
  const req = { method, headers: { 'x-weekly-uid': 'test', authorization: 'Bearer test-token' } } as unknown as IncomingMessage;
  const res = { setHeader: vi.fn(), writeHead: vi.fn().mockReturnThis(), end: vi.fn() };
  await weeklyStart(req, res as unknown as ServerResponse);
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
  return { calls, status: res.writeHead.mock.calls[0][0], body: res.end.mock.calls[0][0] };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  clearManagerStart(user);
  window.location.hash = '';
});

it('reads only group settings and visible paths even if the public request has credentials', async () => {
  const { status, body, calls } = await run('GET');
  expect(status).toBe(200);
  expect(calls.map(url => url.pathname + url.search).sort()).toEqual([
    '/weeklyAccess/public.json', '/weeklyClub.json', '/weeklyMoney/statuses.json', '/weeklyVenueAccess.json',
  ]);
  expect(JSON.parse(body)).toEqual({ access: {}, sessions: {}, members: {}, codes: {}, statuses: book.statuses });
});

it('does not substitute unpaid for a failed status read', async () => {
  const result = await run('GET', { '/weeklyMoney/statuses.json': undefined });
  expect(result.status).toBe(503);
  expect(result.body).toBeUndefined();
});

it('checks the organizer role and passes through Firebase ledger denials', async () => {
  const denied = await run('POST', { '/users/test.json': { uid: 'test', role: 'viewer' } });
  expect(denied.status).toBe(403);
  expect(denied.calls.some(url => url.pathname === '/weeklyMoney.json')).toBe(false);
  const rejected = await run('POST', { '/weeklyMoney.json': undefined });
  expect(rejected.body).toBeUndefined();
  expect(rejected.status).toBe(503);
});

it('seeds only the verified account when the manager response beats the live read', async () => {
  const { calls, body } = await run('POST');
  expect(calls.filter(url => url.searchParams.get('auth') === 'test-token').map(url => url.pathname))
    .toEqual(['/users/test.json', '/weeklyClub.json', '/weeklyVenueAccess.json', '/weeklyMoney.json']);
  vi.stubEnv('PROD', true);
  window.location.hash = '#/weekly/manage';
  vi.stubGlobal('fetch', async () => new Response(body));
  expect(await readLandingProfile(user, new Promise(() => {}))).toEqual(profile);
  expect(managerStart(user)?.ledger).toEqual(book.ledger);
  expect(managerStart({ ...user })).toBeUndefined();
  clearManagerStart(user);
  expect(managerStart(user)).toBeUndefined();
});

it('keeps normal profile lookup on startup failure and skips the private request on public links', async () => {
  vi.stubEnv('PROD', true);
  const fetch = vi.fn(async () => new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', fetch);
  window.location.hash = '#/weekly';
  await readLandingProfile(user, Promise.resolve(null));
  expect(fetch).not.toHaveBeenCalled();
  window.location.hash = '#/';
  expect(await readLandingProfile(user, Promise.resolve(null))).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(managerStart(user)).toBeUndefined();
});

it('skips all protected group reads when the public view is limited to sessions', async () => {
  const access = { codes: false, directory: false, statuses: false, balances: false };
  const result = await run('GET', { '/weeklyAccess/public.json': access, '/weeklyClub/sessions.json': { a: {} } });
  expect(result.calls.map(url => url.pathname + url.search)).toEqual(['/weeklyAccess/public.json', '/weeklyClub/sessions.json']);
  expect(JSON.parse(result.body)).toEqual({ sessions: { a: {} }, members: {}, statuses: {}, codes: {}, access });
});

it('merges individual admin exceptions without reading a disabled ledger', async () => {
  const result = await run('POST', {
    '/users/test.json': { ...profile, isOwner: false },
    '/weeklyAccess/defaults.json': { payments: true, sessions: false, shuttles: false },
    '/weeklyAccess/admins/test.json': { payments: false, shuttles: true },
  });
  expect(result.calls.some(url => url.pathname === '/weeklyMoney.json')).toBe(false);
  expect(JSON.parse(result.body)).toMatchObject({ ledger: {}, statuses: book.statuses,
    access: { sessions: false, shuttles: true, payments: false } });
});
