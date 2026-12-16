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
    // The public path never accepts an account or fetches the private book.
    async function payments() {
      if (req.method === 'GET') {
        return { statuses: (await read('weeklyMoney/statuses')) ?? {} };
      }
      const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
      const uid = req.headers['x-weekly-uid'];
      if (!token || typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return null;
      const profile = await read('users/' + uid, token);
      if (profile?.uid !== uid || !['admin', 'owner'].includes(profile.role)) return null;
      const book = await read('weeklyMoney', token);
      return { profile, ledger: book?.ledger ?? {}, statuses: book?.statuses ?? {} };
    }

    const [club, codes, money] = await Promise.all([
      read('weeklyClub'), read('weeklyVenueAccess'), payments(),
    ]);
    if (!money) return res.writeHead(403).end();
    // An unimported club must still take the spreadsheet fallback.
    if (!club) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      sessions: club.sessions ?? {}, members: club.members ?? {}, codes: codes ?? {}, ...money,
    }));
  } catch {
    // Never log upstream URLs or expose partial data on any failure.
    res.writeHead(503).end();
  }
}
