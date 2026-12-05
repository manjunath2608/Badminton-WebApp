import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadWeeklySheet } from '../../server/loadWeeklySheet.js';
import { buildIcs } from '../../src/utils/calendarFile.js';
import {
  weeklyCalendarEvent,
  type CalendarSession,
} from '../../src/weekly/sessionCalendar.js';

async function publicSession(id: string, database?: string): Promise<CalendarSession | null> {
  if (database) {
    const read = async (path: string) => {
      const response = await fetch(
        new URL('/weeklyClub/' + path + '.json', database),
        { signal: AbortSignal.timeout(10000) },
      );
      if (!response.ok) throw Error('Schedule unavailable.');
      return response.json();
    };
    const session = await read('sessions/' + id);
    if (session) return session as CalendarSession;
    if (!id.startsWith('sheet-') || (await read('managed'))) return null;
  }
  if (!/^sheet-\d+$/.test(id)) return null;
  const sheet = await loadWeeklySheet();
  return sheet[id] ?? null;
}

export async function serveWeeklyCalendar(
  req: IncomingMessage,
  res: ServerResponse,
  database?: string,
) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  const path = new URL(req.url ?? '/', 'https://localhost').pathname;
  const id = /^([\w-]{1,160})\.ics$/.exec(path.split('/').pop() ?? '')?.[1];
  if (!id) {
    res.writeHead(404).end();
    return;
  }
  try {
    const session = await publicSession(id, database);
    const event = session && weeklyCalendarEvent(id, session);
    const body = event && buildIcs(event);
    if (!body) {
      res.writeHead(404).end();
      return;
    }
    res
      .writeHead(200, {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'inline; filename="weekly-badminton.ics"',
        'Cache-Control': 'public, max-age=60, s-maxage=60',
      })
      .end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(503, { 'Retry-After': '60' }).end();
  }
}

export default function weeklyCalendar(req: IncomingMessage, res: ServerResponse) {
  return serveWeeklyCalendar(req, res, process.env.VITE_FIREBASE_DATABASE_URL);
}
