import { create } from 'zustand';
import {
  emptyRegistrationNotificationState,
  loadRegistrationNotificationState,
  markAllItemsRead,
  mergeNotifications,
  saveRegistrationNotificationState,
  scanRequests,
  type RegistrationNotification,
  type RegistrationNotificationState,
} from '../utils/registrationNotifications';
import type { RegistrationRequest } from '../types/registrationRequest';
import type { Tournament } from '../types';

interface RegistrationNotificationStore extends RegistrationNotificationState {
  /** User whose state is loaded (state is persisted per uid). */
  uid: string | null;
  /** Load (or switch to) a user's persisted state. */
  load: (uid: string | null) => void;
  /** Scan loaded requests; returns the notifications that are new. */
  ingestRequests: (
    requests: Record<string, RegistrationRequest>,
    loadedCategoryIds: ReadonlySet<string>,
    tournaments: Record<string, Tournament>
  ) => RegistrationNotification[];
  /** Add notifications that did not come from a request scan (e.g. "not added automatically"). */
  addNotifications: (items: RegistrationNotification[]) => RegistrationNotification[];
  markRead: (key: string) => void;
  markAllRead: () => void;
  setBrowserEnabled: (enabled: boolean) => void;
}

export const useRegistrationNotificationStore = create<RegistrationNotificationStore>()((set, get) => {
  const persist = (patch: Partial<RegistrationNotificationState>) => {
    const next = { ...get(), ...patch };
    set(patch);
    if (next.uid) {
      saveRegistrationNotificationState(next.uid, {
        items: next.items,
        watermarks: next.watermarks,
        browserEnabled: next.browserEnabled,
      });
    }
  };

  return {
    ...emptyRegistrationNotificationState(),
    uid: null,

    load: (uid) => {
      if (get().uid === uid) return;
      set({ uid, ...(uid ? loadRegistrationNotificationState(uid) : emptyRegistrationNotificationState()) });
    },

    ingestRequests: (requests, loadedCategoryIds, tournaments) => {
      const state = get();
      if (!state.uid) return [];
      const { fresh, watermarks } = scanRequests(requests, loadedCategoryIds, tournaments, state);
      const watermarkChanged = JSON.stringify(watermarks) !== JSON.stringify(state.watermarks);
      if (fresh.length === 0 && !watermarkChanged) return [];
      persist({ items: mergeNotifications(state.items, fresh), watermarks });
      return fresh;
    },

    addNotifications: (items) => {
      const state = get();
      if (!state.uid || items.length === 0) return [];
      const known = new Set(state.items.map((item) => item.key));
      const fresh = items.filter((item, index) => !known.has(item.key) && items.findIndex((other) => other.key === item.key) === index);
      if (fresh.length === 0) return [];
      persist({ items: mergeNotifications(state.items, fresh) });
      return fresh;
    },

    markRead: (key) => persist({
      items: get().items.map((item) => (item.key === key && !item.read ? { ...item, read: true } : item)),
    }),

    markAllRead: () => persist({ items: markAllItemsRead(get().items) }),

    setBrowserEnabled: (enabled) => persist({ browserEnabled: enabled }),
  };
});
