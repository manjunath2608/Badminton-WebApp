import type { Members } from './club';
import type { Sessions } from './schedule';

// Only the group-readable weeklyClub board belongs here. Permissions and the
// payment ledger must always come from the authenticated connection.
export type ScheduleSnapshot = {
  source: 'app' | 'sheet';
  sessions: Sessions;
  members: Members;
  savedAt: number;
};

const maxAge = 24 * 60 * 60 * 1000;
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function isSession(value: unknown) {
  return isObject(value) &&
    ['startsAt', 'duration', 'venue', 'courts', 'players', 'notes'].every(key => typeof value[key] === 'string') &&
    typeof value.cancelled === 'boolean' && typeof value.revision === 'number' &&
    (value.waitlist === undefined || typeof value.waitlist === 'string') &&
    (value.signups === undefined || (isObject(value.signups) && Object.values(value.signups).every(
      p => isObject(p) && typeof p.name === 'string' && typeof p.at === 'number',
    )));
}

export function readScheduleCache(key: string): ScheduleSnapshot | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const data = JSON.parse(raw);
    const now = Date.now();
    if (isObject(data) && (data.source === 'app' || data.source === 'sheet') &&
        typeof data.savedAt === 'number' && data.savedAt <= now && now - data.savedAt < maxAge &&
        isObject(data.sessions) && Object.values(data.sessions).every(isSession) &&
        isObject(data.members) && Object.values(data.members).every(m =>
          isObject(m) && typeof m.name === 'string' && typeof m.tier === 'string')) {
      return data as ScheduleSnapshot;
    }
  } catch { /* Storage can be disabled, full or unreadable. */ }
  storeScheduleCache(key, null);
  return null;
}

export function storeScheduleCache(key: string, snapshot: ScheduleSnapshot | null) {
  try {
    if (snapshot) localStorage.setItem(key, JSON.stringify(snapshot));
    else localStorage.removeItem(key);
  } catch { /* The live board also works without persistent storage. */ }
}
