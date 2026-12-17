// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { visitorAccess } from '../../../server/visitorAccess';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it('requires a valid ID token and a current organizer role', async () => {
  const read = vi.fn();
  vi.stubGlobal('fetch', read);
  vi.stubEnv('VITE_FIREBASE_API_KEY', 'test-key');
  vi.stubEnv('VITE_FIREBASE_DATABASE_URL', 'https://test.firebaseio.com/');
  expect(await visitorAccess()).toBe(401);
  expect(read).not.toHaveBeenCalled();
  read.mockResolvedValueOnce(new Response(null, { status: 400 }));
  expect(await visitorAccess('Bearer invalid')).toBe(401);
  for (const role of ['owner', 'admin', 'viewer', null]) {
    read
      .mockResolvedValueOnce(Response.json({ users: [{ localId: 'abc' }] }))
      .mockResolvedValueOnce(Response.json({ role }));
    if (role === 'admin') read.mockResolvedValueOnce(Response.json(null)).mockResolvedValueOnce(Response.json(null));
    expect(await visitorAccess('Bearer test')).toBe(
      role === 'admin' || role === 'owner' ? 200 : 403,
    );
    expect(read.mock.lastCall?.[0].pathname).toBe(role === 'admin' ? '/weeklyAccess/admins/abc.json' : '/users/abc.json');
  }
});

it('enforces statistics defaults and overrides for visitor details and preserves owner access', async () => {
  vi.stubEnv('VITE_FIREBASE_API_KEY', 'test-key');
  vi.stubEnv('VITE_FIREBASE_DATABASE_URL', 'https://test.firebaseio.com/');
  for (const [isOwner, base, override, expected] of [
    [false, false, null, 403], [false, true, false, 403], [false, false, true, 200], [true, false, false, 200],
  ] as const) {
    const read = vi.fn()
      .mockResolvedValueOnce(Response.json({ users: [{ localId: 'abc' }] }))
      .mockResolvedValueOnce(Response.json({ role: 'admin', isOwner }))
      .mockResolvedValueOnce(Response.json({ statistics: base }))
      .mockResolvedValueOnce(Response.json({ statistics: override }));
    vi.stubGlobal('fetch', read);
    expect(await visitorAccess('Bearer test')).toBe(expected);
  }
});
