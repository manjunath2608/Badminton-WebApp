import type { Tournament, TournamentStatus } from '../types';

/**
 * Registration window logic. All instants are absolute ISO strings (UTC);
 * organizers enter and read them in Europe/Stockholm wall-clock time.
 * Pure functions only: callers inject `now`.
 */

export const REGISTRATION_TIME_ZONE = 'Europe/Stockholm';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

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

// ── Window state ─────────────────────────────────────────────────────

export interface RegistrationWindowConfig {
  opensAt?: string;
  deadlineAt?: string;
}

export type RegistrationPhase = 'before_open' | 'open' | 'closed';
export type RegistrationClosedReason = 'deadline' | 'status';

export interface RegistrationWindowState {
  phase: RegistrationPhase;
  closedReason: RegistrationClosedReason | null;
  opensAt: string | null;
  deadlineAt: string | null;
  /** ms until the deadline while open and a deadline is set; otherwise null. */
  msUntilClose: number | null;
  /** ms until opening while before_open; otherwise null. */
  msUntilOpen: number | null;
}

export function isRegistrationStatus(status: TournamentStatus): boolean {
  return status === 'setup' || status === 'registration';
}

/**
 * Resolve the registration window that applies to a tournament. Category
 * (child) tournaments inherit the parent's window unless they set their own.
 */
export function resolveRegistrationWindow(
  tournament: Tournament | undefined,
  tournaments: Record<string, Tournament> = {}
): RegistrationWindowConfig {
  if (!tournament) return {};
  const parent = tournament.parentTournamentId ? tournaments[tournament.parentTournamentId] : undefined;
  const opensAt = tournament.registrationOpensAt || parent?.registrationOpensAt || undefined;
  const deadlineAt = tournament.registrationDeadlineAt || parent?.registrationDeadlineAt || undefined;
  return {
    ...(opensAt ? { opensAt } : {}),
    ...(deadlineAt ? { deadlineAt } : {}),
  };
}

export function getRegistrationWindowState(
  input: { status: TournamentStatus } & RegistrationWindowConfig,
  now: number
): RegistrationWindowState {
  const opens = parseInstant(input.opensAt);
  const deadline = parseInstant(input.deadlineAt);
  const base = {
    opensAt: opens !== null ? new Date(opens).toISOString() : null,
    deadlineAt: deadline !== null ? new Date(deadline).toISOString() : null,
  };

  if (!isRegistrationStatus(input.status)) {
    return { ...base, phase: 'closed', closedReason: 'status', msUntilClose: null, msUntilOpen: null };
  }
  if (deadline !== null && now >= deadline) {
    return { ...base, phase: 'closed', closedReason: 'deadline', msUntilClose: null, msUntilOpen: null };
  }
  if (opens !== null && now < opens) {
    return { ...base, phase: 'before_open', closedReason: null, msUntilClose: null, msUntilOpen: opens - now };
  }
  return {
    ...base,
    phase: 'open',
    closedReason: null,
    msUntilClose: deadline !== null ? deadline - now : null,
    msUntilOpen: null,
  };
}

/** Message explaining why a submission is rejected, or null when it is allowed. */
export function registrationRejectionMessage(state: RegistrationWindowState): string | null {
  if (state.phase === 'open') return null;
  if (state.phase === 'before_open') {
    return `Registration opens ${formatStockholmDateTime(state.opensAt)}.`;
  }
  return state.closedReason === 'deadline'
    ? 'Registration has closed.'
    : 'Registration is no longer open for this tournament.';
}

// ── Countdown stages ─────────────────────────────────────────────────

export type CountdownStage = 'calm' | 'approaching' | 'imminent' | 'urgent' | 'closed';

/**
 * calm        > 7 days  (or no deadline): slow teal pulse
 * approaching 1-7 days: slower amber glow
 * imminent    1h-24h: faster pulse, "5h 12m" countdown
 * urgent      < 1h: red pulse, "42:07" countdown
 */
export function getCountdownStage(msRemaining: number | null): CountdownStage {
  if (msRemaining === null) return 'calm';
  if (msRemaining <= 0) return 'closed';
  if (msRemaining < HOUR) return 'urgent';
  if (msRemaining < DAY) return 'imminent';
  if (msRemaining <= 7 * DAY) return 'approaching';
  return 'calm';
}

/** Visible countdown text, e.g. "6d 4h", "5h 12m", "42:07". */
export function formatCountdown(msRemaining: number): string {
  const ms = Math.max(0, msRemaining);
  if (ms < HOUR) {
    const totalSeconds = Math.ceil(ms / 1000);
    return `${pad(Math.floor(totalSeconds / 60))}:${pad(totalSeconds % 60)}`;
  }
  const totalMinutes = Math.floor(ms / MINUTE);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  return `${hours}h ${minutes}m`;
}

function plural(n: number, unit: string) {
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

/**
 * Coarse text for aria-live. Changes only when the bucket changes (daily, then
 * hourly, then every 10 minutes, then at 5 / 1 minute), so screen readers are
 * not spammed by a per-second countdown.
 */
export function coarseAnnouncement(msRemaining: number): string {
  if (msRemaining <= 0) return 'Registration has closed';
  if (msRemaining >= DAY) return `Registration closes in ${plural(Math.floor(msRemaining / DAY), 'day')}`;
  if (msRemaining >= HOUR) return `Registration closes in ${plural(Math.floor(msRemaining / HOUR), 'hour')}`;
  const minutes = Math.ceil(msRemaining / MINUTE);
  if (minutes > 5) return `Registration closes in under ${plural(Math.ceil(minutes / 10) * 10, 'minute')}`;
  if (minutes > 1) return 'Registration closes in under 5 minutes';
  return 'Registration closes in under 1 minute';
}

/** How long to wait before the next UI refresh, never overshooting a boundary. */
export function nextTickDelay(state: RegistrationWindowState): number | null {
  const remaining = state.phase === 'before_open' ? state.msUntilOpen : state.msUntilClose;
  if (remaining === null) return null;
  const stage = getCountdownStage(remaining);
  const interval = stage === 'urgent' ? 1000 : stage === 'imminent' ? 15_000 : 30_000;
  // Wake up exactly at the boundary so a page left open flips to closed/open.
  return Math.max(250, Math.min(interval, remaining + 50));
}
