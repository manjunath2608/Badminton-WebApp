import type { IncomingMessage, ServerResponse } from 'node:http';

// Keep these reads close to the European database. There is no service
// credential here. Firebase enforces the same rules as for the live client.
export default async function weeklyStart(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.writeHead(405, { Allow: 'GET, POST' }).end();
    return;
  }

  const database = process.env.VITE_FIREBASE_DATABASE_URL;
  if (!database) return res.writeHead(503).end();
  const signal = AbortSignal.timeout(4000);
  async function read(path: string, token?: string) {
    const url = new URL('/' + path + '.json', database);
    if (token) url.searchParams.set('auth', token);
    const response = await fetch(url, { signal, cache: 'no-store', redirect: 'error' });
    if (!response.ok) throw Error('Weekly read unavailable');
    return response.json();
  }

  try {
    if (req.method === 'GET') {
      // Never forward credentials from a group link. Skip protected reads
      // entirely, and do not mistake an unexpected denial for an empty map.
      const access = await read('weeklyAccess/public') ?? {};
      const [club, codes, statuses] = await Promise.all([
        access.directory === false
          ? read('weeklyClub/sessions').then(sessions => ({ sessions }))
          : read('weeklyClub'),
        access.codes === false ? {} : read('weeklyVenueAccess'),
        access.statuses === false ? {} : read('weeklyMoney/statuses'),
      ]);
      if (!club) return res.writeHead(404).end();
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        sessions: club.sessions ?? {}, members: club.members ?? {}, codes: codes ?? {}, statuses: statuses ?? {}, access,
      }));
    }

    const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    const uid = req.headers['x-weekly-uid'];
    if (!token || typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return res.writeHead(403).end();
    const profile = await read('users/' + uid, token);
    if (profile?.uid !== uid || !['admin', 'owner'].includes(profile.role)) return res.writeHead(403).end();
    const owner = profile.role === 'owner' || profile.isOwner === true;
    const flags = owner ? Promise.resolve({}) : Promise.all([
      read('weeklyAccess/defaults', token), read('weeklyAccess/admins/' + uid, token),
    ]).then(([defaults, overrides]) => ({ ...defaults, ...overrides }));
    const [club, codes, access, book] = await Promise.all([
      read('weeklyClub', token), read('weeklyVenueAccess', token), flags,
      flags.then(async (permissions: { payments?: boolean }) => permissions.payments === false
        ? { statuses: await read('weeklyMoney/statuses', token) }
        : read('weeklyMoney', token)),
    ]);
    if (!club) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      sessions: club.sessions ?? {}, members: club.members ?? {}, codes: codes ?? {}, access,
      profile, ledger: book?.ledger ?? {}, statuses: book?.statuses ?? {},
    }));
  } catch {
    // Never log upstream URLs or expose partial data on any failure.
    res.writeHead(503).end();
  }
}
