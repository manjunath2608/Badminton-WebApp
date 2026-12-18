/**
 * Clear app localStorage, but never the persisted pending sync writes:
 * those are unsynced edits (possibly the only copy of offline scores) and
 * must survive a panicked "clear local data" so they can replay on restart.
 */
export function clearBadmintonLocalData(storage: Storage): string[] {
  const removed: string[] = [];
  // Enumerate via length/key(): Object.keys(storage) does not reliably list
  // stored keys across browsers/jsdom.
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key) keys.push(key);
  }
  keys.forEach((key) => {
    if (!key.startsWith('badminton-')) return;
    if (key.startsWith('badminton-pending-sync-writes')) return;
    storage.removeItem(key);
    removed.push(key);
  });
  return removed;
}

