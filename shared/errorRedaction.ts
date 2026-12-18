/**
 * Redaction for client error reports, shared by the browser reporter and the
 * /api/client-error sink (the server re-redacts; it never trusts the client).
 * Reports carry app version, source, route and record IDs for diagnosis, but
 * never player contact data, credentials, or free-form payloads.
 */

export interface ClientErrorReport {
  source: string;
  message: string;
  stack?: string;
  version?: string;
  route?: string;
  context?: Record<string, string>;
}

const MAX_SOURCE = 80;
const MAX_MESSAGE = 500;
const MAX_STACK = 2000;
const MAX_ROUTE = 200;
const MAX_CONTEXT_KEYS = 8;
const MAX_CONTEXT_VALUE = 200;

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// Phone-like runs: optional +, then at least 7 digits with common separators.
const PHONE_PATTERN = /\+?\d[\d\s().-]{6,}\d/g;
// Long opaque tokens (API keys, JWTs, bearer tokens, signed URLs' signatures).
const TOKEN_PATTERN = /\b(?:Bearer\s+)?[A-Za-z0-9_-]{32,}(?:\.[A-Za-z0-9_-]{10,}){0,2}\b/g;
const URL_QUERY_PATTERN = /(\bhttps?:\/\/[^\s?#]+)\?[^\s#]*/gi;

export function redactErrorText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(URL_QUERY_PATTERN, '$1')
    .replace(EMAIL_PATTERN, '[email]')
    .replace(PHONE_PATTERN, '[phone]')
    .replace(TOKEN_PATTERN, '[token]')
    .slice(0, maxLength);
}

function redactContext(value: unknown): Record<string, string> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => typeof entry === 'string' || typeof entry === 'number' || typeof entry === 'boolean')
    .slice(0, MAX_CONTEXT_KEYS)
    .map(([key, entry]) => [
      redactErrorText(key, 40),
      redactErrorText(String(entry), MAX_CONTEXT_VALUE),
    ] as const)
    .filter(([key]) => key.length > 0);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/** Validate + redact an untrusted report body. Returns null when unusable. */
export function sanitizeClientErrorReport(value: unknown): ClientErrorReport | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const source = redactErrorText(raw.source, MAX_SOURCE).trim();
  const message = redactErrorText(raw.message, MAX_MESSAGE).trim();
  if (!source || !message) return null;

  const report: ClientErrorReport = { source, message };
  const stack = redactErrorText(raw.stack, MAX_STACK).trim();
  if (stack) report.stack = stack;
  const version = redactErrorText(raw.version, 20).trim();
  if (/^\d+\.\d+\.\d+$/.test(version)) report.version = version;
  const route = redactErrorText(raw.route, MAX_ROUTE).split('?')[0].trim();
  if (route) report.route = route;
  const context = redactContext(raw.context);
  if (context) report.context = context;
  return report;
}
