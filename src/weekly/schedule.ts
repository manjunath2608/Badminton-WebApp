import { validateSessionStart } from './sessionSlots';
import { sessionCapacity } from './courts';
import type { CalendarSession } from './sessionCalendar';
import { canonicalPlayerName } from '../utils/playerName';
export interface Session extends CalendarSession {
  players: string;
  notes: string;
  revision: number;
  waitlist?: string;
  capacity?: number;
  archived?: boolean;
  archivedAt?: number; // Firebase server time in milliseconds
  // Only app-recorded additions have a known signup time.
  signups?: Record<string, { name: string; at: number }>;
}

export type Sessions = Record<string, Session>;

export const playerNames = (players: string) =>
  players
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);

export async function fetchSchedule(signal: AbortSignal): Promise<Sessions> {
  const response = await fetch(import.meta.env.BASE_URL + 'api/weekly-sheet', {
    signal,
    cache: 'no-store',
  });
  if (!response.ok) throw Error('Google Sheets could not load the schedule.');
  return response.json();
}

export type SessionDraft = Omit<Session, 'revision' | 'signups'>;

export function reviseSession(
  draft: SessionDraft,
  previous?: Session,
): Session {
  if (draft.startsAt !== previous?.startsAt) validateSessionStart(draft.startsAt);
  const names = playerNames(draft.players).map(canonicalPlayerName);
  const normalize = (name: string) => name.toLocaleLowerCase('sv');
  const currentNames = new Set(names.map(normalize));
  if (currentNames.size !== names.length)
    throw new Error('Each player should appear once in the roster.');
  const oldNames = new Set(playerNames(previous?.players ?? '').map(normalize));
  const signups = Object.fromEntries(
    Object.entries(previous?.signups ?? {}).filter(([, entry]) =>
      currentNames.has(normalize(entry.name)),
    ),
  );
  const at = Date.now();
  for (const name of names) {
    if (!oldNames.has(normalize(name)))
      signups[crypto.randomUUID()] = { name, at };
  }
  const capacity = sessionCapacity(draft);
  return {
    ...draft,
    ...(capacity ? { capacity } : {}),
    players: names.join(', '),
    waitlist: playerNames(draft.waitlist ?? '').map(canonicalPlayerName).join(', '),
    signups,
    revision: (previous?.revision ?? 0) + 1,
  };
}
