import type { Match } from '../types';
import { ensureArray } from './firebaseSanitize';

export function getMatchScoreRevision(match: Match): string {
  return JSON.stringify({
    pair1Id: match.pair1Id,
    pair2Id: match.pair2Id,
    status: match.status,
    startedAt: match.startedAt || null,
    completedAt: match.completedAt || null,
    score: {
      ...match.score,
      sets: ensureArray(match.score.sets),
    },
  });
}
