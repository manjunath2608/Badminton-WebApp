const EMAIL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function normalizeEmail(value: string | undefined | null): string {
  return (value ?? '').trim().toLowerCase();
}

export type EmailResult = { ok: true; email: string } | { ok: false; error: string };

/** Trim + lowercase, then check for a sensible address (one @, dotted domain, no spaces). */
export function validateEmail(value: string | undefined | null): EmailResult {
  const email = normalizeEmail(value);
  if (!email) return { ok: false, error: 'Email is required' };
  if (email.length > 254 || email.includes('..') || !EMAIL_PATTERN.test(email)) {
    return { ok: false, error: 'Enter a valid email address, e.g. name@example.com' };
  }
  return { ok: true, email };
}
