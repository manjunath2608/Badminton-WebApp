import { SetScore, MatchStatus, CourtStatus, TournamentStatus, SkillLevel, TOURNAMENT_TYPES, TournamentType } from '../types';
import { parseVenueInstant, REGISTRATION_TIME_ZONE } from './stockholmTime';

const venueDate = new Intl.DateTimeFormat('en-US', {
  timeZone: REGISTRATION_TIME_ZONE, month: 'short', day: 'numeric', year: 'numeric',
});
const venueTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: REGISTRATION_TIME_ZONE, hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
});
const venueDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: REGISTRATION_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});

export function formatDate(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

/** Format an ISO timestamp as "Apr 26, 2026 · 09:00". Falls back to formatDate. */
export function formatDateTime(iso: string | undefined): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const date = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
    return `${date} · ${time}`;
  } catch {
    return formatDate(iso);
  }
}

/** A venue (match/event) time in Stockholm, 24h — never the viewing device's zone. */
export function formatTime(iso: string | undefined): string {
  if (!iso) return '';
  const ms = parseVenueInstant(iso);
  return ms === null ? iso : venueTime.format(new Date(ms));
}

export function formatMatchSchedule(scheduledTime?: string, courtName?: string): string {
  const time = formatTime(scheduledTime);
  if (time && courtName) return `${time} · ${courtName}`;
  return time || courtName || '';
}

/**
 * Format an event range from startsAt → endsAt in venue (Stockholm) time,
 * labelled as such, so every surface agrees whatever zone the device is in.
 * Drops the end time's date if same day.
 */
export function formatDateRange(startsAt?: string, endsAt?: string, fallbackDate?: string): string {
  const start = parseVenueInstant(startsAt);
  if (start === null) return fallbackDate ? formatDate(fallbackDate) : '';
  const startLabel = `${venueDate.format(new Date(start))} · ${venueTime.format(new Date(start))}`;
  const end = parseVenueInstant(endsAt);
  if (end === null || end <= start) return `${startLabel} (Stockholm)`;
  if (venueDay.format(new Date(start)) === venueDay.format(new Date(end))) {
    return `${venueDate.format(new Date(start))} · ${venueTime.format(new Date(start))}–${venueTime.format(new Date(end))} (Stockholm)`;
  }
  return `${startLabel} → ${venueDate.format(new Date(end))} · ${venueTime.format(new Date(end))} (Stockholm)`;
}

export function formatMatchStatus(status: MatchStatus): string {
  const labels: Record<MatchStatus, string> = {
    scheduled: 'Scheduled',
    in_progress: 'Live',
    completed: 'Completed',
    cancelled: 'Cancelled',
    forfeit: 'Forfeit',
  };
  return labels[status] || status;
}

export function formatCourtStatus(status: CourtStatus): string {
  const labels: Record<CourtStatus, string> = {
    available: 'Available',
    in_use: 'In Use',
    maintenance: 'Maintenance',
  };
  return labels[status] || status;
}

export function formatTournamentStatus(status: TournamentStatus): string {
  const labels: Record<TournamentStatus, string> = {
    setup: 'Setup',
    registration: 'Registration',
    group_stage: 'Group Stage',
    knockout: 'Knockout',
    completed: 'Completed',
  };
  return labels[status] || status;
}

export function formatSetScore(set: SetScore): string {
  return set.pair1Points + '-' + set.pair2Points;
}

export function formatMatchScoreLine(sets: SetScore[] | Record<string, SetScore> | undefined | null): string {
  if (!sets) return 'vs';
  // Safety: Firebase may convert arrays to objects with numeric keys
  const setsArray = Array.isArray(sets) ? sets : Object.values(sets);
  const playedSets = setsArray.filter((set) => set.isComplete || set.pair1Points > 0 || set.pair2Points > 0);
  if (playedSets.length === 0) return 'vs';
  return playedSets.map(formatSetScore).join(', ');
}

export function formatTournamentType(type?: TournamentType): { label: string; emoji: string } {
  if (!type) return { label: '', emoji: '' };
  const found = TOURNAMENT_TYPES.find(t => t.value === type);
  if (found) return { label: found.label, emoji: found.emoji };
  return { label: type, emoji: '🏸' };
}

export function formatStageName(stage: string): string {
  const labels: Record<string, string> = {
    group: 'Group Stage',
    round_of_64: 'Round of 64',
    round_of_32: 'Round of 32',
    round_of_16: 'Round of 16',
    quarterfinal: 'Quarter-Final',
    semifinal: 'Semi-Final',
    final: 'Final',
    third_place: '3rd Place',
    knockout_round_robin: 'Knockout',
  };
  return labels[stage] || stage;
}

/** Pass `killGamePoints` only when set 3 really is the kill game (see usesKillGameFormat); a best of 3 is always "Set 3". */
export function formatSetLabel(index: number, killGamePoints?: number): string {
  if (index === 2 && killGamePoints && killGamePoints > 0) {
    return '🔥 KILL GAME';
  }
  return `Set ${index + 1}`;
}

export function formatSkillLevel(level: SkillLevel): string {
  const labels: Record<SkillLevel, string> = {
    beginner: 'Beginner',
    intermediate: 'Intermediate',
    advanced: 'Advanced',
  };
  return labels[level] || level;
}

export function skillLevelEmoji(level: SkillLevel): string {
  const emojis: Record<SkillLevel, string> = {
    beginner: '🟢',
    intermediate: '🟡',
    advanced: '🔴',
  };
  return emojis[level] || '';
}
