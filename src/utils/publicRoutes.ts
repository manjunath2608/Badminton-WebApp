const PUBLIC_SPECTATOR_ROUTE = /^\/tournament\/([^/?#]+)\/(follow|scoreboard|print|join)(?:[?#].*)?$/;

function hashToPath(hash: string): string {
  return hash.startsWith('#') ? hash.slice(1) : hash;
}

export function isPublicSpectatorHash(hash: string): boolean {
  return PUBLIC_SPECTATOR_ROUTE.test(hashToPath(hash));
}

export function getPublicSpectatorTournamentId(hash: string): string | null {
  const match = hashToPath(hash).match(PUBLIC_SPECTATOR_ROUTE);
  if (!match?.[1]) return null;

  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}
