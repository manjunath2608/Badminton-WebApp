import { useCourtStore } from '../../stores/courtStore';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import { useToastStore } from '../../stores/toastStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Group, Match, Pair, Tournament } from '../../types';

export const TID = 'plate-t1';

const doneScore = (winner: 1 | 2, p1: string, p2: string) => ({
  sets: [{ pair1Points: winner === 1 ? 21 : 10, pair2Points: winner === 1 ? 10 : 21, isComplete: true, winnerId: winner === 1 ? p1 : p2 }],
  setsWonByPair1: winner === 1 ? 1 : 0,
  setsWonByPair2: winner === 2 ? 1 : 0,
  totalPointsPair1: winner === 1 ? 21 : 10,
  totalPointsPair2: winner === 1 ? 10 : 21,
  isComplete: true,
  winnerId: winner === 1 ? p1 : p2,
});

/** 2 groups x 4 teams (A1..A4, B1..B4), every group match played, lower number always wins. */
export function seedPlateWorld(ks: Record<string, unknown> = { plateEnabled: true, plateLabel: 'Silver' }, status: Tournament['status'] = 'group_stage') {
  const tournament: Tournament = {
    id: TID, name: 'Plate Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 4, status,
    format: 'pool_to_bracket',
    settings: {
      pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true, numberOfGroups: 2, knockoutFormat: 'bracket',
      knockoutSettings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', ...ks } as Tournament['settings']['knockoutSettings'],
    },
    createdAt: '2026-05-01T00:00:00.000Z', updatedAt: '2026-05-01T00:00:00.000Z',
  };
  const pairs: Record<string, Pair> = {};
  const groups: Record<string, Group> = {};
  const matches: Record<string, Match> = {};
  ['A', 'B'].forEach((g) => {
    const ids = [1, 2, 3, 4].map((n) => `${g}${n}`);
    ids.forEach((id) => {
      pairs[id] = { id, teamName: `Team ${id}`, tournamentId: TID, isActive: true, checkedIn: true, createdAt: 'x', player1: { id: `${id}a`, name: 'P1' }, player2: { id: `${id}b`, name: 'P2' } };
    });
    const matchIds: string[] = [];
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      const id = `m-${ids[i]}-${ids[j]}`;
      matchIds.push(id);
      matches[id] = {
        id, tournamentId: TID, pair1Id: ids[i], pair2Id: ids[j], stage: 'group', groupId: `g-${g}`, round: 1, status: 'completed',
        score: doneScore(1, ids[i], ids[j]), createdAt: 'x', completedAt: 'x',
      } as Match;
    }
    groups[`g-${g}`] = { id: `g-${g}`, tournamentId: TID, name: g, pairIds: ids, matchIds, createdAt: 'x' };
  });
  useTournamentStore.setState({ tournaments: { [TID]: tournament }, activeTournamentId: TID });
  usePairStore.setState({ pairs });
  useGroupStore.setState({ groups });
  useMatchStore.setState({ matches });
}

export function resetPlateWorld() {
  useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
  usePairStore.setState({ pairs: {} });
  useGroupStore.setState({ groups: {} });
  useMatchStore.setState({ matches: {} });
  useCourtStore.setState({ courts: {} });
  useToastStore.setState({ toasts: [] });
  localStorage.clear();
}
