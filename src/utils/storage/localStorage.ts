const STORAGE_PREFIX = 'badminton-';

export function clearAllTournamentData(): void {
  const keys = Object.keys(localStorage).filter(k => k.startsWith(STORAGE_PREFIX));
  keys.forEach(k => localStorage.removeItem(k));
}

export function exportTournamentData(): string {
  const data: Record<string, unknown> = {};
  const keys = Object.keys(localStorage).filter(k => k.startsWith(STORAGE_PREFIX));
  keys.forEach(k => {
    try {
      data[k] = JSON.parse(localStorage.getItem(k) || '');
    } catch {
      data[k] = localStorage.getItem(k);
    }
  });
  return JSON.stringify(data, null, 2);
}

/**
 * Export only data related to a specific tournament
 */
export function exportSingleTournament(tournamentId: string): string {
  const data: Record<string, unknown> = {};

  // Export the bracket key directly
  const bracketKey = `${STORAGE_PREFIX}bracket-${tournamentId}`;
  const bracketData = localStorage.getItem(bracketKey);
  if (bracketData) {
    try {
      data[bracketKey] = JSON.parse(bracketData);
    } catch {
      data[bracketKey] = bracketData;
    }
  }

  // For each persisted store, filter to only this tournament's records
  const storeKeys = ['tournaments', 'pairs', 'matches', 'groups', 'courts'];
  storeKeys.forEach(storeKey => {
    const fullKey = `${STORAGE_PREFIX}${storeKey}`;
    const raw = localStorage.getItem(fullKey);
    if (!raw) return;

    try {
      const parsed = JSON.parse(raw);
      if (parsed?.state) {
        const stateKey = Object.keys(parsed.state).find(k => typeof parsed.state[k] === 'object' && k !== 'activeTournamentId');
        if (stateKey) {
          const records = parsed.state[stateKey];
          const filtered: Record<string, unknown> = {};
          Object.entries(records).forEach(([id, record]) => {
            const rec = record as Record<string, unknown>;
            if (storeKey === 'tournaments') {
              if (id === tournamentId) filtered[id] = record;
            } else if (rec.tournamentId === tournamentId) {
              filtered[id] = record;
            }
          });
          data[fullKey] = {
            ...parsed,
            state: { ...parsed.state, [stateKey]: filtered },
          };
        }
      }
    } catch {
      // Skip malformed data
    }
  });

  return JSON.stringify(data, null, 2);
}

export function importTournamentData(json: string): boolean {
  try {
    const data = JSON.parse(json);
    if (typeof data !== 'object' || data === null) return false;

    // Only import keys that match our storage prefix
    Object.entries(data).forEach(([key, value]) => {
      if (!key.startsWith(STORAGE_PREFIX)) return;
      localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    });
    return true;
  } catch {
    return false;
  }
}
