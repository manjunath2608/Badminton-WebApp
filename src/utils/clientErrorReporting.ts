import { APP_VERSION } from '../version';
import {
  sanitizeClientErrorReport,
  type ClientErrorReport,
} from '../../shared/errorRedaction';

/**
 * Fire-and-forget error telemetry to /api/client-error (Vercel function logs).
 * Redacted before sending and again on the server; capped per session and
 * deduped so a render loop cannot flood the sink. Never throws, never blocks
 * the UI, and is a no-op outside production builds.
 */

const MAX_REPORTS_PER_SESSION = 10;
const sentSignatures = new Set<string>();
let sentCount = 0;

export interface ReportClientErrorInput {
  source: string;
  error?: unknown;
  message?: string;
  context?: Record<string, string>;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && error !== null) {
    const record = error as Record<string, unknown>;
    if (typeof record.message === 'string') return record.message;
    if (typeof record.code === 'string') return record.code;
  }
  return 'Unknown error';
}

function currentRoute(): string {
  if (typeof window === 'undefined') return '';
  // Hash route path only — query strings can carry names or tokens.
  return window.location.hash.split('?')[0].slice(0, 200);
}

export function buildClientErrorReport(input: ReportClientErrorInput): ClientErrorReport | null {
  return sanitizeClientErrorReport({
    source: input.source,
    message: input.message ?? errorMessage(input.error),
    stack: input.error instanceof Error ? input.error.stack : undefined,
    version: APP_VERSION,
    route: currentRoute(),
    context: input.context,
  });
}

export function reportClientError(input: ReportClientErrorInput): void {
  try {
    if (!import.meta.env.PROD || typeof fetch === 'undefined') return;
    if (sentCount >= MAX_REPORTS_PER_SESSION) return;
    const report = buildClientErrorReport(input);
    if (!report) return;
    const signature = `${report.source}:${report.message}`;
    if (sentSignatures.has(signature)) return;
    sentSignatures.add(signature);
    sentCount += 1;
    void fetch(`${import.meta.env.BASE_URL}api/client-error`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
      keepalive: true,
      credentials: 'omit',
    }).catch(() => {
      // Telemetry must never surface as a user-facing failure.
    });
  } catch {
    // Same: reporting is best-effort only.
  }
}

/** Test hook: reset the per-session dedupe/cap state. */
export function resetClientErrorReportingForTests(): void {
  sentSignatures.clear();
  sentCount = 0;
}
