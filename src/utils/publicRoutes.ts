const PUBLIC_SPECTATOR_ROUTE = /^\/tournament\/[^/?#]+\/(scoreboard|print)(?:[?#].*)?$/;

export function isPublicSpectatorHash(hash: string): boolean {
  const path = hash.startsWith('#') ? hash.slice(1) : hash;
  return PUBLIC_SPECTATOR_ROUTE.test(path);
}
