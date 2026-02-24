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
  if (setsArray.length === 0) return 'vs';
  return setsArray.map(formatSetScore).join(', ');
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
    round_of_16: 'Round of 16',
    quarterfinal: 'Quarter-Final',
    semifinal: 'Semi-Final',
    final: 'Final',
    third_place: '3rd Place',
    knockout_round_robin: 'Knockout',
  };
  return labels[stage] || stage;
}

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
