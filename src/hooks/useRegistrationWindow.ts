import { useEffect, useMemo, useState } from 'react';
import { useTournamentStore } from '../stores/tournamentStore';
import { resolveDisplayStatus, useTournamentNavContext } from '../navigation/phase';
import type { Tournament } from '../types';
import {
  getRegistrationWindowState,
  nextTickDelay,
  resolveRegistrationWindow,
  type RegistrationWindowState,
} from '../utils/registrationWindow';

/**
 * Live registration window state for a tournament. Re-evaluates on a timer so a
 * page left open flips from open to closed (and before_open to open) on time.
 */
export function useRegistrationWindow(tournament: Tournament | undefined): RegistrationWindowState | null {
  const tournaments = useTournamentStore((s) => s.tournaments);
  const [now, setNow] = useState(() => Date.now());

  const config = useMemo(
    () => resolveRegistrationWindow(tournament, tournaments),
    [tournament, tournaments]
  );
  // A finished event's parent keeps its stored 'registration' status: read it through its categories.
  const { displayStatus } = useTournamentNavContext(tournament?.id);
  const status = tournament ? resolveDisplayStatus(tournament, displayStatus) : undefined;
  const state = useMemo(
    () => (status ? getRegistrationWindowState({ status, ...config }, now) : null),
    [status, config, now]
  );

  const delay = state ? nextTickDelay(state) : null;
  useEffect(() => {
    if (delay === null) return undefined;
    // Resync with the wall clock when the tab becomes active again.
    const timer = setTimeout(() => setNow(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [delay, now]);

  useEffect(() => {
    const refresh = () => setNow(Date.now());
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, []);

  return state;
}
