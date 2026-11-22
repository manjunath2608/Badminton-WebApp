import { sessionCapacity } from './courts.js';
import type { Sheet } from 'read-excel-file/node';
type SheetSession = {
  startsAt: string;
  venue: string;
  duration: string;
  courts: string;
  players: string;
  cancelled: boolean;
  notes: string;
  revision: number;
  capacity?: number;
};
type Sessions = Record<string, SheetSession>;

export function readSchedule(sheets: Sheet[]): Sessions {
  const headers = [
    'Date & Time',
    'Duration',
    'Venue',
    'Courts',
    'Players',
    'Player Count',
    'Notes & Waitlist',
  ];
  for (const { data } of sheets) {
    const start = data.findIndex((row) =>
      headers.every((header) => row.includes(header)),
    );
    if (start < 0) continue;
    const columns = headers.map((header) => data[start].indexOf(header));
    const sessions: Sessions = {};
    for (let index = start + 1; index < data.length; index++) {
      const [date, duration, venue, courts, roster, , notes] = columns.map(
        (column) => data[index][column],
      );
      if (String(date).includes('Activity Summary')) break;
      if (!date && !duration && !venue) continue;
      if (!(date instanceof Date) || !venue)
        throw new Error(
          'Check the date and venue in schedule row ' + (index + 1) + '.',
        );
      // Excel fractional days can decode one millisecond before the printed minute.
      const startsAt = new Date(Math.round(date.getTime() / 60000) * 60000)
        .toISOString()
        .slice(0, 16);
      const cancelled = /^no game$|^cancelled$|^canceled$/i.test(
        String(roster).trim(),
      );
      const courtNumbers = String(courts ?? '');
      const capacity = sessionCapacity({ courts: courtNumbers });
      sessions['sheet-' + index] = {
        startsAt,
        venue: String(venue).trim(),
        duration: String(duration ?? ''),
        ...(capacity ? { capacity } : {}),
        courts: courtNumbers,
        players: cancelled
          ? ''
          : String(roster ?? '')
              .split(/[,\n]/)
              .map((n) => n.trim())
              .filter(Boolean)
              .join(', '),
        cancelled,
        notes: String(notes ?? ''),
        revision: 1,
      };
    }
    return sessions;
  }
  throw new Error(
    'The event schedule headers could not be found in the workbook.',
  );
}
