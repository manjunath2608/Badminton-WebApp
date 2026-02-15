import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import { Group } from '../types';

interface GroupState {
  groups: Record<string, Group>;
  addGroup: (group: Group) => void;
  addGroups: (groups: Group[]) => void;
  getGroup: (id: string) => Group | undefined;
  getGroupsByTournament: (tournamentId: string) => Group[];
  deleteGroupsByTournament: (tournamentId: string) => void;
  createGroups: (tournamentId: string, groupDistribution: string[][], groupNames?: string[]) => Group[];
  createEmptyGroups: (tournamentId: string, count: number) => Group[];
  updateGroupPairs: (groupId: string, pairIds: string[]) => void;
  updateGroupCourt: (groupId: string, courtId: string) => void;
}

export const useGroupStore = create<GroupState>()(
  persist(
    (set, get) => ({
      groups: {},

      addGroup: (group) => {
        set((state) => ({
          groups: { ...state.groups, [group.id]: group },
        }));
      },

      addGroups: (groups) => {
        set((state) => {
          const updated = { ...state.groups };
          groups.forEach((g) => {
            updated[g.id] = g;
          });
          return { groups: updated };
        });
      },

      getGroup: (id) => get().groups[id],

      getGroupsByTournament: (tournamentId) =>
        Object.values(get().groups)
          .filter((g) => g.tournamentId === tournamentId)
          .sort((a, b) => a.name.localeCompare(b.name)),

      deleteGroupsByTournament: (tournamentId) => {
        set((state) => {
          const updated: Record<string, Group> = {};
          Object.values(state.groups).forEach((g) => {
            if (g.tournamentId !== tournamentId) updated[g.id] = g;
          });
          return { groups: updated };
        });
      },

      createGroups: (tournamentId, groupDistribution, groupNames) => {
        const names = groupNames || groupDistribution.map((_, i) => String.fromCharCode(65 + i));
        const newGroups: Group[] = groupDistribution.map((pairIds, i) => ({
          id: uuidv4(),
          tournamentId,
          name: names[i],
          pairIds,
          courtId: undefined,
          matchIds: [],
          createdAt: new Date().toISOString(),
        }));

        set((state) => {
          const updated = { ...state.groups };
          newGroups.forEach((g) => {
            updated[g.id] = g;
          });
          return { groups: updated };
        });

        return newGroups;
      },

      createEmptyGroups: (tournamentId, count) => {
        const newGroups: Group[] = Array.from({ length: count }, (_, i) => ({
          id: uuidv4(),
          tournamentId,
          name: String.fromCharCode(65 + i),
          pairIds: [],
          courtId: undefined,
          matchIds: [],
          createdAt: new Date().toISOString(),
        }));

        set((state) => {
          const updated = { ...state.groups };
          newGroups.forEach((g) => {
            updated[g.id] = g;
          });
          return { groups: updated };
        });

        return newGroups;
      },

      updateGroupPairs: (groupId, pairIds) => {
        set((state) => {
          const existing = state.groups[groupId];
          if (!existing) return state;
          return {
            groups: {
              ...state.groups,
              [groupId]: { ...existing, pairIds },
            },
          };
        });
      },

      updateGroupCourt: (groupId, courtId) => {
        set((state) => {
          const existing = state.groups[groupId];
          if (!existing) return state;
          return {
            groups: {
              ...state.groups,
              [groupId]: { ...existing, courtId },
            },
          };
        });
      },
    }),
    { name: 'badminton-groups' }
  )
);
