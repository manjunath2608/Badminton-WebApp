import { useEffect, useMemo, useRef } from 'react';
import { useAuth } from '../components/AuthContext';
import { useSyncStatus } from '../components/FirebaseSyncProvider';
import { usePermissions } from './usePermissions';
import { usePairStore } from '../stores/pairStore';
import { subscribeToRegistrationRequests, useRegistrationRequestStore } from '../stores/registrationRequestStore';
import { useToastStore } from '../stores/toastStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { runAutoAccept } from '../utils/registrationAutoAccept';
import { useSeekingPartnersPublisher } from './useSeekingPartnersPublisher';
import { useRegistrationNotifications } from './useRegistrationNotifications';
import { canReceiveRegistrationNotifications } from '../utils/registrationNotifications';

/**
 * While a signed-in editor/admin/owner has a tournament open, watch the registration
 * requests of that event (root + all categories) and turn pending public team requests
 * into teams, honouring the "Automatically add new registrations" setting.
 */
export function useAutoAcceptRegistrations(tournamentId: string | undefined) {
  const { user, appUser, isConfigured } = useAuth();
  const { canManageTeams, role } = usePermissions();
  const syncStatus = useSyncStatus();
  const tournaments = useTournamentStore((s) => s.tournaments);
  const requests = useRegistrationRequestStore((s) => s.requests);
  const notifiedRef = useRef(new Set<string>());

  // Wait for the first sync so local pairs are loaded before duplicates are judged.
  const ready = canManageTeams && (!isConfigured || syncStatus === 'synced');
  const resolvedBy = `auto:${appUser?.uid || user?.uid || 'local-organizer'}`;

  const idsKey = useMemo(() => {
    const tournament = tournamentId ? tournaments[tournamentId] : undefined;
    if (!tournament) return '';
    const rootId = tournament.parentTournamentId || tournament.id;
    const ids = new Set<string>([rootId]);
    Object.values(tournaments).forEach((candidate) => {
      if (candidate.parentTournamentId === rootId) ids.add(candidate.id);
    });
    return Array.from(ids).sort().join('|');
  }, [tournamentId, tournaments]);

  // Persistent bell entries (editor/admin/owner only), including arrivals while the app was closed.
  const notificationUid = appUser?.uid || user?.uid || (isConfigured ? null : 'local-organizer');
  const reportProblem = useRegistrationNotifications(
    notificationUid,
    ready && canReceiveRegistrationNotifications(role),
    idsKey ? idsKey.split('|') : []
  );

  useEffect(() => {
    if (!ready || !idsKey) return undefined;
    const unsubscribers = idsKey.split('|').map((id) => subscribeToRegistrationRequests(id, () => {}));
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [ready, idsKey]);

  // Keep the public "looking for a partner" list in step with the requests.
  useSeekingPartnersPublisher(tournamentId, ready);

  useEffect(() => {
    if (!ready || !idsKey) return;
    void runAutoAccept(
      new Set(idsKey.split('|')),
      resolvedBy,
      {
        getPairs: () => usePairStore.getState().pairs,
        addPair: (input) => usePairStore.getState().addPair(input),
        approveRequest: (tid, rid, by) => useRegistrationRequestStore.getState().approveRegistrationRequest(tid, rid, by),
        getTournaments: () => useTournamentStore.getState().tournaments,
        getRequests: () => useRegistrationRequestStore.getState().requests,
        notify: ({ type, message, requestId, categoryId }) => {
          // New arrivals and "needs review" notices go through the bell (which also toasts);
          // keep the plain toast for everyone who is not a bell recipient.
          if (type === 'warning' && requestId && categoryId && canReceiveRegistrationNotifications(role)) {
            reportProblem({ requestId, categoryId, message });
            return;
          }
          if (type === 'success' && canReceiveRegistrationNotifications(role)) return;
          useToastStore.getState().addToast({ type, message, duration: 8000 });
        },
      },
      notifiedRef.current
    );
  }, [ready, idsKey, requests, tournaments, resolvedBy, role, reportProblem]);
}
