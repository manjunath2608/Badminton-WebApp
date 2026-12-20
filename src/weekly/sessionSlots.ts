import {
  instantToStockholmLocal,
  stockholmLocalToInstant,
} from '../utils/registrationWindow';
import type { Sessions } from './schedule';

export const halfHours = Array.from(
  { length: 48 },
  (_, index) =>
    String(Math.floor(index / 2)).padStart(2, '0') +
    (index % 2 ? ':30' : ':00'),
);

export const weekdays = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

// Next date (YYYY-MM-DD) on or after `date` that falls on `weekday`
// (0 = Sunday). Lets the custom-start picker choose a day of the week and
// have the calendar date follow it.
export function dateForWeekday(date: string, weekday: number) {
  const day = new Date(date + 'T00:00:00Z');
  if (Number.isNaN(day.getTime())) return date;
  day.setUTCDate(day.getUTCDate() + ((weekday - day.getUTCDay() + 7) % 7));
  return day.toISOString().slice(0, 10);
}

export function weekdayOf(date: string) {
  const day = new Date(date + 'T00:00:00Z');
  return Number.isNaN(day.getTime()) ? 0 : day.getUTCDay();
}

export function validateSessionStart(startsAt: string) {
  if (
    !halfHours.includes(startsAt.slice(11)) ||
    instantToStockholmLocal(stockholmLocalToInstant(startsAt)) !== startsAt
  )
    throw Error(
      'Choose a valid Stockholm date and a start time on the hour or half hour.',
    );
}

export function regularSlots(venue: string, sessions: Sessions, now: Date) {
  const local = instantToStockholmLocal(now.toISOString());
  const today = new Date(local.slice(0, 10) + 'T00:00:00Z');
  const booked = new Set(
    Object.values(sessions)
      .filter((s) => !s.archived && !s.cancelled && s.venue === venue)
      .map((s) => s.startsAt),
  );
  return [
    { day: 'Friday', weekday: 5, time: '18:00' },
    { day: 'Sunday', weekday: 0, time: '10:00' },
  ].map(({ day, weekday, time }) => {
    const date = new Date(today);
    date.setUTCDate(
      date.getUTCDate() + ((weekday - today.getUTCDay() + 7) % 7),
    );
    let start = date.toISOString().slice(0, 10) + 'T' + time;
    while (start <= local || booked.has(start)) {
      date.setUTCDate(date.getUTCDate() + 7);
      start = date.toISOString().slice(0, 10) + 'T' + time;
    }
    return {
      day,
      time,
      start,
      dateLabel: date.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }),
    };
  });
}
