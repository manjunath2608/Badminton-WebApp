import { pathToFileURL } from 'node:url';

const retentionMs = 7 * 24 * 60 * 60 * 1000;

export async function expireWeeklyArchives(databaseUrl, token, now = Date.now()) {
  const sessions = new URL(databaseUrl);
  sessions.pathname = '/weeklyClub/sessions.json';
  sessions.searchParams.set('orderBy', '"archived"');
  sessions.searchParams.set('equalTo', 'true');
  const response = await fetch(sessions, {signal: AbortSignal.timeout(20000)});
  if (!response.ok) throw Error('Could not read archived sessions (HTTP ' + response.status + ').');
  const archived = await response.json() ?? {};
  const totals = { dated: 0, deleted: 0 };
  for (const [id, session] of Object.entries(archived)) {
    if (!session.archived) continue;
    const legacy = session.archivedAt == null;
    if (!legacy && !(session.archivedAt <= now - retentionMs)) continue;
    const url = new URL(databaseUrl);
    const path = '/weeklyClub/sessions/' + encodeURIComponent(id);
    url.pathname = path + (legacy ? '/archivedAt.json' : '.json');
    url.searchParams.set('auth', token);
    const result = await fetch(url, {
      method: legacy ? 'PUT' : 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: legacy ? JSON.stringify({ '.sv': 'timestamp' }) : undefined,
      signal: AbortSignal.timeout(20000),
    });
    if (!result.ok) {
      // Firebase checks the current archive state atomically. A restore or a
      // second cleanup can legitimately change eligibility after our query.
      if (result.status === 401 || result.status === 403) {
        const latestUrl = new URL(databaseUrl);
        latestUrl.pathname = path + '.json';
        const read = await fetch(latestUrl, { signal: AbortSignal.timeout(20000) });
        if (read.ok) {
          const latest = await read.json();
          if (!latest?.archived || (legacy ? latest.archivedAt != null : latest.archivedAt !== session.archivedAt)) continue;
        }
      }
      throw Error('Archive cleanup write failed (HTTP ' + result.status + ').');
    }
    totals[legacy ? 'dated' : 'deleted']++;
  }
  return totals;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { databaseUrl, apiKey, email, password } = JSON.parse(process.env.WEEKLY_ARCHIVE_CREDENTIAL);
  const auth = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(apiKey), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
    signal: AbortSignal.timeout(20000),
  });
  if (!auth.ok) throw Error('Archive cleanup sign-in failed (HTTP ' + auth.status + ').');
  const { idToken } = await auth.json();
  const totals = await expireWeeklyArchives(databaseUrl, idToken);
  console.log('Started retention for ' + totals.dated + ' existing archives. Deleted ' + totals.deleted + ' expired sessions.');
}
