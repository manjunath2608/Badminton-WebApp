import type { Session } from './schedule';

const conflict =
  'Another organizer changed this session. Close the editor and reopen it to use the latest roster.';

export async function saveWeeklySession(
  endpoint: URL,
  value: Session,
  expectedRevision: number,
  getToken: () => Promise<string>,
) {
  // A disconnected realtime transaction can remain queued indefinitely. Use a
  // conditional HTTP write so the deadline also stops any unsent request.
  const controller = new AbortController();
  const signal = controller.signal;
  let timer: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(
        Error(
          'The server did not confirm the save. Check your connection and reopen the session to check its courts before retrying.',
        ),
      );
    }, 15000);
  });
  async function write() {
    const token = await getToken();
    signal.throwIfAborted();
    const read = await fetch(endpoint, {
      headers: { 'X-Firebase-ETag': 'true' },
      cache: 'no-store',
      signal,
    });
    if (!read.ok)
      throw Error(
        'Could not read the latest session. Check your connection and try again.',
      );
    const current: Session | null = await read.json();
    if ((current?.revision ?? 0) !== expectedRevision) throw Error(conflict);
    const etag = read.headers.get('ETag');
    if (!etag)
      throw Error('Could not verify the current session. Please try again.');

    const url = new URL(endpoint);
    url.searchParams.set('auth', token);
    const result = await fetch(url, {
      method: 'PUT',
      headers: { 'if-match': etag, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...value,
        archivedAt: value.archived
          ? current?.archivedAt ?? { '.sv': 'timestamp' }
          : undefined,
      }),
      signal,
      cache: 'no-store',
    });
    if (result.status === 412) throw Error(conflict);
    if (result.status === 401 || result.status === 403)
      throw Error(
        'The save was denied. Check that you are signed in as a club admin or owner and reopen the session.',
      );
    if (!result.ok)
      throw Error(
        'Could not confirm the save. Reopen the session to check the latest details.',
      );
  }
  try {
    await Promise.race([deadline, write()]);
  } catch (err) {
    if (err instanceof TypeError)
      throw Error(
        'Connection interrupted. Check your connection and reopen the session to verify the save.',
      );
    throw err;
  } finally {
    clearTimeout(timer!);
  }
}
