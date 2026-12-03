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
  const roleUrl = new URL(
    'users/' + encodeURIComponent(uid) + '/role.json',
    database.replace(/\/?$/, '/'),
  );
  roleUrl.searchParams.set('auth', token);
  const roleResponse = await fetch(roleUrl, {
    signal: AbortSignal.timeout(6000),
    redirect: 'error',
  });
  if (roleResponse.status === 401 || roleResponse.status === 403) return 403;
  if (!roleResponse.ok) throw Error('Could not verify organizer role');
  const role = await roleResponse.json();
  return role === 'owner' || role === 'admin' ? 200 : 403;
}
