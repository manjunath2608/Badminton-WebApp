import { Court, Match } from '../../types';

export interface MatchSchedulePlan {
  matchId: string;
  courtId: string;
  scheduledTime: string;
}

interface AutoScheduleOptions {
  startTime: string;
  matchMinutes?: number;
  breakMinutes?: number;
}

const STAGE_ORDER: Record<string, number> = {
  group: 1,
  round_of_64: 2,
  round_of_32: 3,
  round_of_16: 4,
  quarterfinal: 5,
  semifinal: 6,
  third_place: 7,
  final: 8,
  knockout_round_robin: 9,
};

function toLocalTimestamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join('-') + `T${pad(date.getHours())}:${pad(date.getMinutes())}:00`;
}

function sortMatchesForSchedule(a: Match, b: Match): number {
  return (
    (STAGE_ORDER[a.stage] || 99) - (STAGE_ORDER[b.stage] || 99)
    || (a.round || 0) - (b.round || 0)
    // Main and plate bracket share stage names; within a stage the main bracket goes first.
    || (a.bracket === 'plate' ? 1 : 0) - (b.bracket === 'plate' ? 1 : 0)
    || (a.groupId || '').localeCompare(b.groupId || '')
    || a.createdAt.localeCompare(b.createdAt)
    || a.id.localeCompare(b.id)
  );
}

function hasPairConflict(match: Match, busyPairs: Set<string>) {
  return busyPairs.has(match.pair1Id) || busyPairs.has(match.pair2Id);
}

export function autoScheduleMatches(
  matches: Match[],
  courts: Court[],
  options: AutoScheduleOptions
): MatchSchedulePlan[] {
  const activeCourts = courts.filter((court) => court.status !== 'maintenance');
  if (activeCourts.length === 0 || matches.length === 0) return [];

  const slotMinutes = Math.max(5, (options.matchMinutes || 25) + (options.breakMinutes || 0));
  const start = new Date(options.startTime);
  if (Number.isNaN(start.getTime())) return [];

  // Only matches whose teams are both known (TBD knockout slots wait for their feeder results).
  const pending = matches
    .filter((match) => match.status === 'scheduled' && !!match.pair1Id && !!match.pair2Id)
    .sort(sortMatchesForSchedule);
  const plan: MatchSchedulePlan[] = [];

  let slot = 0;
  while (pending.length > 0) {
    const slotStart = new Date(start.getTime() + slot * slotMinutes * 60 * 1000);
    const scheduledTime = toLocalTimestamp(slotStart);
    const busyPairs = new Set<string>();
    let courtIndex = 0;
    let cursor = 0;

    while (courtIndex < activeCourts.length && cursor < pending.length) {
      const match = pending[cursor];
      if (hasPairConflict(match, busyPairs)) {
        cursor++;
        continue;
      }

      plan.push({
        matchId: match.id,
        courtId: activeCourts[courtIndex].id,
        scheduledTime,
      });
      busyPairs.add(match.pair1Id);
      busyPairs.add(match.pair2Id);
      pending.splice(cursor, 1);
      courtIndex++;
    }

    slot++;
  }

  return plan;
}
