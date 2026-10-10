import { Court, Match } from '../../types';

export function assignMatchToCourt(
  match: Match,
  courts: Court[]
): string | null {
  // Find available court with fewest matches played (fair rotation)
  const available = courts
    .filter(c => c.status === 'available')
    .sort((a, b) => a.matchesPlayed - b.matchesPlayed);
  
  return available.length > 0 ? available[0].id : null;
}

export function autoAssignMatches(
  scheduledMatches: Match[],
  courts: Court[]
): Map<string, string> { // matchId -> courtId
  const assignments = new Map<string, string>();
  const assignedCourtIds = new Set<string>();
  const courtUsage = new Map<string, number>();

  courts.forEach(c => courtUsage.set(c.id, c.matchesPlayed));

  const available = courts.filter(c => c.status === 'available');

  scheduledMatches.forEach(match => {
    // Never put a match with an unknown team on a court (TBD knockout slot).
    if (!match.pair1Id || !match.pair2Id) return;
    // Filter out courts already assigned in this batch
    const free = available.filter(c => !assignedCourtIds.has(c.id));
    if (free.length === 0) return;

    // Sort by usage for fair rotation
    free.sort((a, b) => (courtUsage.get(a.id) || 0) - (courtUsage.get(b.id) || 0));

    const court = free[0];
    assignments.set(match.id, court.id);
    assignedCourtIds.add(court.id);
    courtUsage.set(court.id, (courtUsage.get(court.id) || 0) + 1);
  });

  return assignments;
}
