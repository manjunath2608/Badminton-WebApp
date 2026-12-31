export const REGISTRATION_TIME_ZONE = 'Europe/Stockholm';

const DAY = 86_400_000;

// ── Time zone conversion ─────────────────────────────────────────────

const partsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: REGISTRATION_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function wallParts(utcMs: number) {
  const out: Record<string, number> = {};
  partsFormatter.formatToParts(new Date(utcMs)).forEach((part) => {
    if (part.type !== 'literal') out[part.type] = Number(part.value);
  });
  return out as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** Offset (ms) of Europe/Stockholm from UTC at the given instant. */
function offsetMsAt(utcMs: number): number {
  const p = wallParts(utcMs);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

function pad(n: number, width = 2) {
  return String(n).padStart(width, '0');
}

const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/;

/**
 * Convert a Stockholm wall-clock value ("YYYY-MM-DDTHH:mm", as produced by
 * <input type="datetime-local">) to an absolute ISO instant, independent of the
 * device time zone. A wall time skipped by the spring-forward gap resolves to the
 * moment the clock jumps; an ambiguous (autumn) wall time resolves to the first
 * (summer time) occurrence. Returns null for malformed input.
 */
export function stockholmLocalToInstant(local: string): string | null {
  const match = LOCAL_PATTERN.exec(local.trim());
  if (!match) return null;
  const [y, mo, d, h, mi] = match.slice(1).map(Number);
  const naive = Date.UTC(y, mo - 1, d, h, mi);
  if (Number.isNaN(naive)) return null;
  const check = new Date(naive);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59) return null;

  const offsetBefore = offsetMsAt(naive - DAY);
  const offsetAfter = offsetMsAt(naive + DAY);
  const candidates = Array.from(new Set([naive - offsetBefore, naive - offsetAfter])).sort((a, b) => a - b);

  const exact = candidates.find((candidate) => {
    const p = wallParts(candidate);
    return p.year === y && p.month === mo && p.day === d && p.hour === h && p.minute === mi;
  });
  // No exact match means the wall time falls in the spring-forward gap; the
  // pre-gap offset moves it forward by the skipped hour.
  const resolved = exact ?? naive - offsetBefore;
  return new Date(resolved).toISOString();
}

/** Convert an ISO instant to the Stockholm wall-clock "YYYY-MM-DDTHH:mm" form. */
export function instantToStockholmLocal(iso: string | undefined | null): string {
  const ms = parseInstant(iso);
  if (ms === null) return '';
  const p = wallParts(ms);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** Human-readable Stockholm date/time, 24h, e.g. "29 Mar 2026, 03:30 CEST". */
export function formatStockholmDateTime(iso: string | undefined | null): string {
  const ms = parseInstant(iso);
  if (ms === null) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: REGISTRATION_TIME_ZONE,
    hourCycle: 'h23',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(ms));
}

export function parseInstant(iso: string | undefined | null): number | null {
  if (!iso || typeof iso !== 'string') return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * A stored venue time as an instant. Event/session/match times are saved as
 * Stockholm wall-clock values without a zone ("2027-02-20T09:00:00"); those
 * mean 09:00 in Stockholm whatever zone the viewing device is in. A value
 * that carries a zone is a true instant and is used as is.
 */
export function parseVenueInstant(iso: string | undefined | null): number | null {
  if (!iso || typeof iso !== 'string') return null;
  const raw = iso.trim();
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(raw)) return parseInstant(raw);
  const instant = stockholmLocalToInstant(raw.slice(0, 16));
  return instant ? Date.parse(instant) : null;
}
