import { useEffect, useRef } from 'react';
import { ref, update } from 'firebase/database';
import { getFirebaseDatabase } from '../lib/firebase';
import { useRegistrationRequestStore } from '../stores/registrationRequestStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { seekingPartnersForSnapshots, snapshotScopeIds } from '../utils/seekingPartners';

const REFRESH_MS = 60_000;

/**
 * Organizer clients publish the sanitised "players looking for a partner" list to
 * publicTournaments/{id}/seekingPartners whenever the registration requests change (a player is
 * listed, paired, removed, moved) and once a minute (so the list disappears after the
 * registration window closes). Only that one child is written, so scores/teams in the same
 * snapshot are untouched. If the database rules do not know the field yet the write is
 * rejected; that is swallowed and the app keeps working without the public list.
 */
export function useSeekingPartnersPublisher(tournamentId: string | undefined, enabled: boolean) {
  const requests = useRegistrationRequestStore((s) => s.requests);
  const loaded = useRegistrationRequestStore((s) => s.loadedTournamentIds);
  const tournaments = useTournamentStore((s) => s.tournaments);
  const lastWritten = useRef(new Map<string, string>());

  useEffect(() => {
    if (!enabled || !tournamentId) return undefined;
    const db = getFirebaseDatabase();
    if (!db) return undefined;

    const publish = (force = false) => {
      const all = useTournamentStore.getState().tournaments;
      const root = all[tournamentId];
      if (!root) return;
      const rootId = root.parentTournamentId || root.id;
      const snapshotIds = snapshotScopeIds(rootId, all);
      const lists = seekingPartnersForSnapshots(
        snapshotIds,
        all,
        useRegistrationRequestStore.getState().requests,
        useRegistrationRequestStore.getState().loadedTournamentIds,
        Date.now()
      );
      const updates: Record<string, unknown> = {};
      for (const [snapshotId, list] of Object.entries(lists)) {
        const value = Object.fromEntries(list.map((partner) => [partner.id, partner]));
        const serialised = JSON.stringify(value);
        // The minute timer forces a rewrite: a snapshot write elsewhere may have replaced the node
        // without the list, and the change check alone would never restore it.
        if (!force && lastWritten.current.get(snapshotId) === serialised) continue;
        lastWritten.current.set(snapshotId, serialised);
        updates[`publicTournaments/${snapshotId}/seekingPartners`] = list.length > 0 ? value : null;
      }
      if (Object.keys(updates).length === 0) return;
      update(ref(db), updates).catch((err) => {
        // Not fatal (rules not deployed yet, snapshot not published yet, offline): retry next change.
        Object.keys(updates).forEach((path) => lastWritten.current.delete(path.split('/')[1]));
        console.warn('Could not publish players looking for a partner:', err);
      });
    };

    publish();
    const timer = setInterval(() => publish(true), REFRESH_MS);
    return () => clearInterval(timer);
  }, [enabled, tournamentId, requests, loaded, tournaments]);
}
