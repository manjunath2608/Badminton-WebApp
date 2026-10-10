import { REGISTRATION_TIME_ZONE, parseInstant } from './registrationWindow';

/**
 * Client-side iCalendar (.ics) export for the event, plus the "open in maps" link.
 * Timed events are written in UTC (no VTIMEZONE needed, calendar apps convert for the viewer);
 * events with only a date become all-day events.
 */

export interface CalendarEventInput {
  uid: string;
  title: string;
  /** ISO instant of the start (preferred). */
  startsAt?: string;
  /** ISO instant of the end (optional). */
  endsAt?: string;
  /** Date-only fallback ("YYYY-MM-DD") used for an all-day event when there is no start instant. */
  date?: string;
  location?: string;
  description?: string;
  url?: string;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const DEFAULT_DURATION_MS = 2 * HOUR;

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

function utcStamp(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getUTCFullYear(), 4)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function dateStamp(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getUTCFullYear(), 4)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

const stockholmParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: REGISTRATION_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

function stockholmWall(ms: number) {
  const out: Record<string, number> = {};
  stockholmParts.formatToParts(new Date(ms)).forEach((p) => {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  });
  return out as { year: number; month: number; day: number; hour: number; minute: number };
}

/** RFC 5545 TEXT escaping. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** Fold a content line to at most 75 octets per line (continuations start with one space). */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  let limit = 75;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > limit) {
      parts.push(current);
      current = '';
      bytes = 0;
      limit = 74;
    }
    current += char;
    bytes += size;
  }
  if (current) parts.push(current);
  return parts.join('\r\n ');
}

/** Returns the .ics text, or null when the event has neither a start instant nor a valid date. */
export function buildIcs(event: CalendarEventInput, now: number = Date.now()): string | null {
  const start = parseInstant(event.startsAt);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Shuttle Smashers//Tournament//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.uid.replace(/[\r\n]/g, '')}@shuttle-smashers`,
    `DTSTAMP:${utcStamp(now)}`,
  ];

  if (start !== null) {
    const wall = stockholmWall(start);
    const end = parseInstant(event.endsAt);
    const startsAtMidnight = wall.hour === 0 && wall.minute === 0;
    if (startsAtMidnight && (end === null || end <= start)) {
      // A bare date stored as a Stockholm midnight: all-day event on that Stockholm calendar day.
      const day = Date.UTC(wall.year, wall.month - 1, wall.day);
      lines.push(`DTSTART;VALUE=DATE:${dateStamp(day)}`, `DTEND;VALUE=DATE:${dateStamp(day + DAY)}`);
    } else {
      const endMs = end !== null && end > start ? end : start + DEFAULT_DURATION_MS;
      lines.push(`DTSTART:${utcStamp(start)}`, `DTEND:${utcStamp(endMs)}`);
    }
  } else {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(event.date || '');
    if (!match) return null;
    const day = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (Number.isNaN(day)) return null;
    lines.push(`DTSTART;VALUE=DATE:${dateStamp(day)}`, `DTEND;VALUE=DATE:${dateStamp(day + DAY)}`);
  }

  lines.push(`SUMMARY:${escapeIcsText(event.title)}`);
  if (event.location) lines.push(`LOCATION:${escapeIcsText(event.location)}`);
  if (event.description) lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
  if (event.url) lines.push(`URL:${event.url.replace(/[\r\n]/g, '')}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

export function icsFileName(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase();
  return `${slug || 'event'}.ics`;
}

/** Triggers a browser download of the .ics file. */
export function downloadIcs(fileName: string, content: string): void {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function mapsSearchUrl(venue: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venue)}`;
}
