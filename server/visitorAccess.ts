// Firebase verifies the ID token and identifies its account. Read the current role
// with that same token so role changes take effect on the next detail request.
export async function visitorAccess(
  authorization?: string,
): Promise<200 | 401 | 403> {
  const token = authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return 401;
  const key = process.env.VITE_FIREBASE_API_KEY;
  const database = process.env.VITE_FIREBASE_DATABASE_URL;
  if (!key || !database) throw Error('Missing Firebase configuration');
  const accountUrl = new URL(
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup',
  );
  accountUrl.searchParams.set('key', key);
  const account = await fetch(accountUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: token }),
    signal: AbortSignal.timeout(6000),
  });
  if (account.status === 400 || account.status === 401) return 401;
  if (!account.ok) throw Error('Could not verify account');
  const uid = (await account.json()).users?.[0]?.localId;
  if (typeof uid !== 'string' || !uid || /[.#$/[\]]/.test(uid)) return 401;
  async function read(path: string) {
    const url = new URL(path + '.json', database!.replace(/\/?$/, '/'));
    url.searchParams.set('auth', token!);
    const response = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: 'error' });
    if (response.status === 401 || response.status === 403) return undefined;
    if (!response.ok) throw Error('Could not verify organizer access');
    return response.json();
  }
  const profile = await read('users/' + encodeURIComponent(uid));
  if (profile?.role === 'owner') return 200;
  if (profile?.role !== 'admin') return 403;
  if (profile.isOwner === true) return 200;
  const [defaults, overrides] = await Promise.all([
    read('weeklyAccess/defaults'), read('weeklyAccess/admins/' + encodeURIComponent(uid)),
  ]);
  if (defaults === undefined || overrides === undefined) return 403;
  return (overrides?.statistics ?? defaults?.statistics ?? true) === true ? 200 : 403;
}
