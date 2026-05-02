import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type NotificationType = 'match_complete' | 'match_starting' | 'stage_change' | 'score_conflict' | 'team_update';

export interface AppNotification {
  id: string;
  tournamentId: string;
  type: NotificationType;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
}

export interface NotificationPreferences {
  match_complete: boolean;
  match_starting: boolean;
  stage_change: boolean;
  score_conflict: boolean;
  team_update: boolean;
}

interface NotificationState {
  notifications: AppNotification[];
  enabled: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  preferences: NotificationPreferences;
  // Follow teams: Record<tournamentId, Set<pairId>>
  followedTeams: Record<string, string[]>;
  addNotification: (n: Omit<AppNotification, 'id' | 'timestamp' | 'read'>) => void;
  markRead: (id: string) => void;
  markAllRead: (tournamentId: string) => void;
  clearAll: (tournamentId: string) => void;
  toggleEnabled: () => void;
  toggleSound: () => void;
  toggleVibration: () => void;
  setPreference: (type: keyof NotificationPreferences, value: boolean) => void;
  followTeam: (tournamentId: string, pairId: string) => void;
  unfollowTeam: (tournamentId: string, pairId: string) => void;
  isFollowing: (tournamentId: string, pairId: string) => boolean;
  getFollowedTeams: (tournamentId: string) => string[];
  getUnreadCount: (tournamentId: string) => number;
}

let notifCounter = 0;

export const useNotificationStore = create<NotificationState>()(
  persist(
    (set, get) => ({
      notifications: [],
      enabled: false,
      soundEnabled: true,
      vibrationEnabled: true,
      preferences: {
        match_complete: true,
        match_starting: true,
        stage_change: true,
        score_conflict: true,
        team_update: true,
      },
      followedTeams: {},

      addNotification: (n) => {
        // Check preferences — skip if this type is disabled
        const prefs = get().preferences;
        if (!prefs[n.type]) return;

        const id = `notif_${Date.now()}_${++notifCounter}`;
        const notification: AppNotification = {
          ...n,
          id,
          timestamp: new Date().toISOString(),
          read: false,
        };
        set((state) => ({
          notifications: [notification, ...state.notifications].slice(0, 100),
        }));

        // Play sound if enabled
        if (get().soundEnabled) {
          try {
            const ctx = new AudioContext();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.frequency.value = n.type === 'match_complete' ? 880 : 660;
            gain.gain.value = 0.1;
            osc.start();
            osc.stop(ctx.currentTime + 0.15);
            setTimeout(() => ctx.close(), 200);
          } catch {
            // Audio not available
          }
        }

        // Vibration for mobile
        if (get().vibrationEnabled && 'vibrate' in navigator) {
          try {
            navigator.vibrate(n.type === 'match_complete' ? [100, 50, 100] : [80]);
          } catch {
            // Vibration not available
          }
        }

        // Browser notification if enabled
        if (get().enabled && 'Notification' in window && Notification.permission === 'granted') {
          new Notification(notification.title, {
            body: notification.message,
            icon: './shuttle-smashers-logo.jpg',
            tag: id,
          });
        }
      },

      markRead: (id) =>
        set((state) => ({
          notifications: state.notifications.map((n) =>
            n.id === id ? { ...n, read: true } : n
          ),
        })),

      markAllRead: (tournamentId) =>
        set((state) => ({
          notifications: state.notifications.map((n) =>
            n.tournamentId === tournamentId ? { ...n, read: true } : n
          ),
        })),

      clearAll: (tournamentId) =>
        set((state) => ({
          notifications: state.notifications.filter((n) => n.tournamentId !== tournamentId),
        })),

      toggleEnabled: () => {
        const newEnabled = !get().enabled;
        if (newEnabled && 'Notification' in window && Notification.permission === 'default') {
          Notification.requestPermission();
        }
        set({ enabled: newEnabled });
      },

      toggleSound: () => set({ soundEnabled: !get().soundEnabled }),

      toggleVibration: () => set({ vibrationEnabled: !get().vibrationEnabled }),

      setPreference: (type, value) =>
        set((state) => ({
          preferences: { ...state.preferences, [type]: value },
        })),

      followTeam: (tournamentId, pairId) =>
        set((state) => {
          const current = state.followedTeams[tournamentId] || [];
          if (current.includes(pairId)) return state;
          return {
            followedTeams: {
              ...state.followedTeams,
              [tournamentId]: [...current, pairId],
            },
          };
        }),

      unfollowTeam: (tournamentId, pairId) =>
        set((state) => {
          const current = state.followedTeams[tournamentId] || [];
          return {
            followedTeams: {
              ...state.followedTeams,
              [tournamentId]: current.filter((id) => id !== pairId),
            },
          };
        }),

      isFollowing: (tournamentId, pairId) => {
        const teams = get().followedTeams[tournamentId] || [];
        return teams.includes(pairId);
      },

      getFollowedTeams: (tournamentId) => get().followedTeams[tournamentId] || [],

      getUnreadCount: (tournamentId) =>
        get().notifications.filter((n) => n.tournamentId === tournamentId && !n.read).length,
    }),
    { name: 'badminton-notifications' }
  )
);
