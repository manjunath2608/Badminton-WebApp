import { useCallback, useEffect } from 'react';
import { useRegistrationRequestStore } from '../stores/registrationRequestStore';
import { useRegistrationNotificationStore } from '../stores/registrationNotificationStore';
import { useNotificationStore } from '../stores/notificationStore';
import { useToastStore } from '../stores/toastStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { playRegistrationChime, showBrowserNotification } from '../utils/browserNotify';
import {
  problemNotification,
  summarizeBacklog,
  type RegistrationNotification,
} from '../utils/registrationNotifications';

/** Backlog (arrived while closed) is summarised instead of toasting every request. */
const MAX_INDIVIDUAL_ALERTS = 3;

/**
 * Feeds the bell: turns registration requests of the watched categories into persistent
 * notifications (per user, with a per-category watermark so nothing is lost while the app was
 * closed), and raises a toast, a chime and (opt-in) a browser notification for new ones.
 * Only mounted for editor/admin/owner (`enabled`), never for visitors or scorekeepers.
 *
 * Returns `reportProblem` for "not added automatically" notices from the auto-accept loop.
 */
export function useRegistrationNotifications(uid: string | null | undefined, enabled: boolean, categoryIds: string[]) {
  const requests = useRegistrationRequestStore((s) => s.requests);
  const loaded = useRegistrationRequestStore((s) => s.loadedTournamentIds);
  const tournaments = useTournamentStore((s) => s.tournaments);
  const idsKey = categoryIds.slice().sort().join('|');

  const alert = useCallback((fresh: RegistrationNotification[]) => {
    if (fresh.length === 0) return;
    const sound = useNotificationStore.getState().soundEnabled;
    const browser = useRegistrationNotificationStore.getState().browserEnabled;
    const individual = fresh.length <= MAX_INDIVIDUAL_ALERTS ? fresh : [];
    const summary = fresh.length > MAX_INDIVIDUAL_ALERTS ? `${fresh.length} registration updates: ${summarizeBacklog(fresh)}` : null;
    individual.forEach((item) => {
      useToastStore.getState().addToast({ type: item.kind === 'problem' ? 'warning' : 'info', message: item.message, duration: 8000 });
      if (browser) showBrowserNotification('Registration', item.message, item.key);
    });
    if (summary) {
      useToastStore.getState().addToast({ type: 'info', message: summary, duration: 8000 });
      if (browser) showBrowserNotification('Registration', summary, `summary:${fresh[0].key}`);
    }
    if (sound) playRegistrationChime();
  }, []);

  useEffect(() => {
    if (enabled && uid) useRegistrationNotificationStore.getState().load(uid);
  }, [enabled, uid]);

  useEffect(() => {
    if (!enabled || !uid || !idsKey) return;
    const loadedIds = new Set(idsKey.split('|').filter((id) => loaded[id]));
    if (loadedIds.size === 0) return;
    alert(useRegistrationNotificationStore.getState().ingestRequests(requests, loadedIds, tournaments));
  }, [enabled, uid, idsKey, requests, loaded, tournaments, alert]);

  return useCallback((args: { requestId: string; categoryId: string; message: string }) => {
    if (!enabled || !uid) return;
    const item = problemNotification({
      ...args,
      tournaments: useTournamentStore.getState().tournaments,
      now: new Date().toISOString(),
    });
    alert(useRegistrationNotificationStore.getState().addNotifications([item]));
  }, [enabled, uid, alert]);
}
