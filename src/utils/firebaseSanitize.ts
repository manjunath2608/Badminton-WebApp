/**
 * Firebase Realtime Database converts JavaScript arrays to objects with numeric keys.
 * e.g., ["a", "b"] becomes {"0": "a", "1": "b"}
 *
 * This utility ensures values that should be arrays are always arrays,
 * regardless of whether they come from localStorage or Firebase.
 */

/**
 * Ensure a value is an array. If it's a Firebase-style object with numeric keys,
 * convert it to an array. If null/undefined, return empty array.
 */
export function ensureArray<T = unknown>(value: T[] | Record<string, T> | null | undefined): T[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') {
    return Object.values(value);
  }
  return [];
}

/**
 * Ensure match score sets is always a valid array of SetScore objects.
 */
export function ensureSetsArray(sets: unknown): Array<{ pair1Points: number; pair2Points: number; isComplete: boolean; winnerId?: string }> {
  const arr = ensureArray(sets as unknown[] | Record<string, unknown> | null | undefined);
  return arr.map((raw) => {
    const s = (raw ?? {}) as { pair1Points?: number; pair2Points?: number; isComplete?: boolean; winnerId?: string };
    return {
      pair1Points: s.pair1Points ?? 0,
      pair2Points: s.pair2Points ?? 0,
      isComplete: s.isComplete ?? false,
      ...(s.winnerId ? { winnerId: s.winnerId } : {}),
    };
  });
}
