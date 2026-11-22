import type { Sheet } from 'read-excel-file/browser';

export const workbookUrl = 'https://docs.google.com/spreadsheets/d/1Xv_ZSu9E8JVEmGbIudERfU3qJKRVZaogm19-D2VoSVA';
export const scheduleTabUrl = workbookUrl + '/edit#gid=694524050';

export interface Session {
  startsAt: string; // Stockholm wall time, also used by datetime-local inputs
  duration: string;
  venue: string;
  courts: string;
  players: string;
  notes: string;
  cancelled: boolean;
  revision: number;
  // Only app-recorded additions have a known signup time.
  signups?: Record<string, { name: string; at: number }>;
}

export type Sessions = Record<string, Session>;

export const playerNames = (players: string) => players.split(/[,\n]/).map(s => s.trim()).filter(Boolean);

export function readSchedule(sheets: Sheet[]): Sessions {
  const headers = ['Date & Time', 'Duration', 'Venue', 'Courts', 'Players', 'Player Count', 'Notes & Waitlist'];
  for (const { data } of sheets) {
    const start = data.findIndex(row => headers.every(header => row.includes(header)));
    if (start < 0) continue;
    const columns = headers.map(header => data[start].indexOf(header));
    const sessions: Sessions = {};
    for (let index = start + 1; index < data.length; index++) {
      const [date, duration, venue, courts, roster, , notes] = columns.map(column => data[index][column]);
      if (String(date).includes('Activity Summary')) break;
      if (!date && !duration && !venue) continue;
      if (!(date instanceof Date) || !venue) throw new Error('Check the date and venue in schedule row ' + (index + 1) + '.');
      // Excel fractional days can decode one millisecond before the printed minute.
      const startsAt = new Date(Math.round(date.getTime() / 60000) * 60000).toISOString().slice(0, 16);
      const cancelled = /^no game$|^cancelled$|^canceled$/i.test(String(roster).trim());
      sessions['sheet-' + index] = {
        startsAt, venue: String(venue).trim(), duration: String(duration ?? ''), courts: String(courts ?? ''),
        players: cancelled ? '' : playerNames(String(roster ?? '')).join(', '),
        cancelled, notes: String(notes ?? ''), revision: 1,
      };
    }
    return sessions;
  }
  throw new Error('The event schedule headers could not be found in the workbook.');
}

export async function fetchSchedule(signal: AbortSignal) {
  const response = await fetch(workbookUrl + '/export?format=xlsx', { signal, cache: 'no-store', credentials: 'omit' });
  if (!response.ok) throw new Error('Google Sheets could not load the schedule.');
  const { default: readWorkbook } = await import('read-excel-file/browser');
  return readSchedule(await readWorkbook(await response.arrayBuffer()));
}

export type SessionDraft = Omit<Session, 'revision' | 'signups'>;

export function reviseSession(draft: SessionDraft, previous?: Session): Session {
  const names = playerNames(draft.players);
  const normalize = (name: string) => name.toLocaleLowerCase('sv');
  const currentNames = new Set(names.map(normalize));
  if (currentNames.size !== names.length) throw new Error('Each player should appear once in the roster.');
  const oldNames = new Set(playerNames(previous?.players ?? '').map(normalize));
  const signups = Object.fromEntries(Object.entries(previous?.signups ?? {})
    .filter(([, entry]) => currentNames.has(normalize(entry.name))));
  const at = Date.now();
  for (const name of names) {
    if (!oldNames.has(normalize(name))) signups[crypto.randomUUID()] = { name, at };
  }
  return { ...draft, players: names.join(', '), signups, revision: (previous?.revision ?? 0) + 1 };
}
