import { SetScore, MatchStatus, CourtStatus, TournamentStatus, SkillLevel, TOURNAMENT_TYPES, TournamentType } from '../types';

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

export function formatTime(iso: string | undefined): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  } catch {
    return iso;
  }
}

export function formatMatchSchedule(scheduledTime?: string, courtName?: string): string {
  const time = formatTime(scheduledTime);
  if (time && courtName) return `${time} · ${courtName}`;
  return time || courtName || '';
}

/** Format a date range from startsAt → endsAt. Drops the end if same day, drops time if not provided. */
export function formatDateRange(startsAt?: string, endsAt?: string, fallbackDate?: string): string {
  if (!startsAt) return fallbackDate ? formatDate(fallbackDate) : '';
  const sameDay = endsAt && startsAt.split('T')[0] === endsAt.split('T')[0];
  if (sameDay) {
    const d = formatDate(startsAt);
    const sTime = startsAt.split('T')[1]?.slice(0, 5);
    const eTime = endsAt!.split('T')[1]?.slice(0, 5);
    if (sTime && eTime) return `${d} · ${sTime}–${eTime}`;
    return d;
  }
  const start = formatDateTime(startsAt);
  const end = endsAt ? formatDateTime(endsAt) : '';
  return end ? `${start} → ${end}` : start;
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
