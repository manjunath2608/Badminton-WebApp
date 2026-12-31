import type { Tournament, TournamentStatus } from '../types';
import { parseInstant, formatStockholmDateTime } from './stockholmTime';
export { REGISTRATION_TIME_ZONE, parseInstant, parseVenueInstant, formatStockholmDateTime, instantToStockholmLocal, stockholmLocalToInstant } from './stockholmTime';

/**
 * Registration window logic. All instants are absolute ISO strings (UTC);
 * organizers enter and read them in Europe/Stockholm wall-clock time.
 * Pure functions only: callers inject `now`.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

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
    return `${String(Math.floor(totalSeconds / 60)).padStart(2, '0')}:${String(totalSeconds % 60).padStart(2, '0')}`;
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
