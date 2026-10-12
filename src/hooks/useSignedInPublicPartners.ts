import { useEffect } from 'react';
import { onValue, ref } from 'firebase/database';
import { getFirebaseDatabase } from '../lib/firebase';
import { useSeekingPartnersStore } from '../stores/seekingPartnersStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { sanitizePublicSeekingPartners } from '../utils/seekingPartners';

/**
 * A signed-in organizer who opens a spectator / join page does NOT use the public
 * snapshot sync (that is for anonymous visitors), so the public "looking for a
 * partner" list was never loaded into the store for them and the page looked empty.
 * This mirrors just that node (public data: id, category, first name, note) while
 * a signed-in session is on a public route.
 */
export function useSignedInPublicPartners(enabled: boolean, routeTournamentId: string | null) {
  const rootId = useTournamentStore((s) => {
    if (!routeTournamentId) return null;
    const tournament = s.tournaments[routeTournamentId];
    return tournament?.parentTournamentId || routeTournamentId;
  });

  useEffect(() => {
    if (!enabled || !rootId) return undefined;
    const db = getFirebaseDatabase();
    if (!db) return undefined;

    const unsubscribe = onValue(
      ref(db, `publicTournaments/${rootId}/seekingPartners`),
      (snap) => useSeekingPartnersStore.getState().setPartners(sanitizePublicSeekingPartners(snap.val())),
      (err) => console.error('Public partner list listener error:', err)
    );
    return unsubscribe;
  }, [enabled, rootId]);
}
