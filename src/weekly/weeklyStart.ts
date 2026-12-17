import type { Access } from './access';
import type { User } from 'firebase/auth';
import type { AppUser } from '../types/auth';
import type { Members } from './club';
import type { Ledger, StatusMap } from './finance';
import type { Sessions } from './schedule';

export type WeeklyStart = {
  access: Access;
  sessions: Sessions;
  members: Members;
  statuses: StatusMap;
  codes: Record<string, string>;
};
type ManagerStart = WeeklyStart & { profile: AppUser; ledger: Ledger };

declare global {
  interface Window {
    weeklyStart?: Promise<WeeklyStart | null>;
  }
}

export function completeStart(data: WeeklyStart | null): data is WeeklyStart {
  return !!(data?.access && data.sessions && data.members && data.statuses && data.codes);
}

export function isClubLanding(hash: string) {
  return /^(?:#\/(?:weekly\/manage\/?)?(?:\?.*)?)?$/.test(hash);
}

// Only carry a verified response across the landing redirect. Never persist a
// profile or a private ledger, or share them between different sign-ins.
const starts = new WeakMap<User, ManagerStart>();
export function managerStart(user: User) {
  return starts.get(user);
}
export function clearManagerStart(user: User) {
  starts.delete(user);
}

async function fetchManager(user: User): Promise<ManagerStart> {
  const token = await user.getIdToken();
  const response = await fetch(import.meta.env.BASE_URL + 'api/weekly-start', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'X-Weekly-Uid': user.uid },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) throw Error('No weekly startup data');
  const data: ManagerStart = await response.json();
  if (!completeStart(data) || !data.ledger || data.profile?.uid !== user.uid ||
      !['owner', 'admin'].includes(data.profile.role)) throw Error('Invalid weekly startup data');
  return data;
}

// Keep the SDK read running. A faster SDK, a missing profile, or a failed
// accelerator must preserve the existing sign-up and role resolution flow.
export async function readLandingProfile(user: User, sdk: Promise<AppUser | null>) {
  if (!import.meta.env.PROD || !isClubLanding(window.location.hash)) return sdk;
  const result = await Promise.any([
    sdk.then(profile => ({ profile })),
    fetchManager(user),
  ]);
  if ('ledger' in result && isClubLanding(window.location.hash)) {
    starts.set(user, result);
    window.setTimeout(() => {
      if (starts.get(user) === result) starts.delete(user);
    }, 5000);
  }
  return result.profile;
}
