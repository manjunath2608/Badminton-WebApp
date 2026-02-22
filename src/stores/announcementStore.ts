import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import { Announcement } from '../types/announcement';

interface AnnouncementState {
  announcements: Record<string, Announcement>;
  addAnnouncement: (data: Omit<Announcement, 'id' | 'createdAt'>) => string;
  deleteAnnouncement: (id: string) => void;
  togglePin: (id: string) => void;
  getAnnouncementsByTournament: (tournamentId: string) => Announcement[];
  getLatestAnnouncement: (tournamentId: string) => Announcement | undefined;
  getPinnedAnnouncements: (tournamentId: string) => Announcement[];
  deleteAnnouncementsByTournament: (tournamentId: string) => void;
}

export const useAnnouncementStore = create<AnnouncementState>()(
  persist(
    (set, get) => ({
      announcements: {},

      addAnnouncement: (data) => {
        const id = uuidv4();
        const announcement: Announcement = {
          ...data,
          id,
          createdAt: new Date().toISOString(),
        };
        set((state) => ({
          announcements: { ...state.announcements, [id]: announcement },
        }));
        return id;
      },

      deleteAnnouncement: (id) => {
        set((state) => {
          const { [id]: _, ...rest } = state.announcements;
          return { announcements: rest };
        });
      },

      togglePin: (id) => {
        set((state) => {
          const ann = state.announcements[id];
          if (!ann) return state;
          return {
            announcements: {
              ...state.announcements,
              [id]: { ...ann, isPinned: !ann.isPinned },
            },
          };
        });
      },

      getAnnouncementsByTournament: (tournamentId) => {
        return Object.values(get().announcements)
          .filter((a) => a.tournamentId === tournamentId)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      },

      getLatestAnnouncement: (tournamentId) => {
        const pinned = get().getPinnedAnnouncements(tournamentId);
        if (pinned.length > 0) return pinned[0];
        const all = get().getAnnouncementsByTournament(tournamentId);
        return all.length > 0 ? all[0] : undefined;
      },

      getPinnedAnnouncements: (tournamentId) => {
        return Object.values(get().announcements)
          .filter((a) => a.tournamentId === tournamentId && a.isPinned)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      },

      deleteAnnouncementsByTournament: (tournamentId) => {
        set((state) => {
          const filtered: Record<string, Announcement> = {};
          Object.entries(state.announcements).forEach(([id, a]) => {
            if (a.tournamentId !== tournamentId) filtered[id] = a;
          });
          return { announcements: filtered };
        });
      },
    }),
    { name: 'badminton-announcements' }
  )
);
