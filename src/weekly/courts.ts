export const playersPerCourt = 5;
// The exception applies to the whole session, regardless of court count.
export const maxExtraPlayers = 2;

// A bare number identifies one court. "4 courts" gives the count explicitly.
export function courtCount(value: string): number | undefined {
  const text = value.trim().toLowerCase();
  const count = /^(\d+)\s*courts?$/.exec(text);
  if (count) {
    const n = Number(count[1]);
    return n >= 1 && n <= 100 ? n : undefined;
  }
  return numberedCourts(value)?.length;
}

export function numberedCourts(value: string): number[] | undefined {
  const text = value.trim().toLowerCase();
  const numbers = new Set<number>();
  const parts = text
    .replace(/^courts?\s+/, '')
    .replace(/\s*[-–—]\s*/g, '-')
    .split(/[\s,;&/]+/)
    .filter(Boolean);
  for (const part of parts) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!match) return undefined;
    const first = Number(match[1]),
      last = Number(match[2] ?? match[1]);
    if (
      !Number.isSafeInteger(last) ||
      first < 1 ||
      first > last ||
      last - first >= 100
    )
      return undefined;
    for (let n = first; n <= last; n++) numbers.add(n);
  }
  return numbers.size && numbers.size <= 100 ? [...numbers] : undefined;
}

export function sessionCapacity(session: {
  courts: string;
  capacity?: number;
}) {
  const count = courtCount(session.courts);
  return count ? count * playersPerCourt : session.capacity;
}
