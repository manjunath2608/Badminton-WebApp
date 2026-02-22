import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface AppNotification {
  id: string;
  tournamentId: string;
  type: 'match_complete' | 'match_starting' | 'stage_change' | 'score_conflict';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
}

interface NotificationState {
  notifications: AppNotification[];
  enabled: boolean;
  soundEnabled: boolean;
  addNotification: (n: Omit<AppNotification, 'id' | 'timestamp' | 'read'>) => void;
  markRead: (id: string) => void;
  markAllRead: (tournamentId: string) => void;
  clearAll: (tournamentId: string) => void;
  toggleEnabled: () => void;
  toggleSound: () => void;
  getUnreadCount: (tournamentId: string) => number;
}

let notifCounter = 0;

export const useNotificationStore = create<NotificationState>()(
  persist(
    (set, get) => ({
      notifications: [],
      enabled: true,
      soundEnabled: true,

      addNotification: (n) => {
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

      getUnreadCount: (tournamentId) =>
        get().notifications.filter((n) => n.tournamentId === tournamentId && !n.read).length,
    }),
    { name: 'badminton-notifications' }
  )
);
