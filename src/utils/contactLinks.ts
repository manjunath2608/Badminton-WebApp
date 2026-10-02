import { formatSwedishMobile, normalizeSwedishMobile } from './swedishPhone';

/** Digits only, no "+": the form wa.me expects. Returns '' when the phone is not usable. */
export function whatsappDigits(phone: string | undefined | null): string {
  const raw = (phone ?? '').trim();
  if (!raw) return '';
  const normalized = normalizeSwedishMobile(raw);
  if (normalized.ok) return normalized.e164.replace(/\D/g, '');
  // Non-Swedish or hand-typed organizer entries: only trust an explicit international number.
  return /^\+\d{8,15}$/.test(raw.replace(/[\s\-().]/g, '')) ? raw.replace(/\D/g, '') : '';
}

/** https://wa.me/<digits>[?text=...], or null when there is no usable number. */
export function whatsappLink(phone: string | undefined | null, text?: string): string | null {
  const digits = whatsappDigits(phone);
  if (!digits) return null;
  const message = text?.trim();
  return `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
}

/** mailto: link, or null when the address is empty or contains whitespace/control characters. */
export function mailtoLink(email: string | undefined | null, subject?: string): string | null {
  const address = (email ?? '').trim();
  if (!address || /[\s<>,;]/.test(address) || !address.includes('@')) return null;
  const topic = subject?.trim();
  return `mailto:${encodeURIComponent(address).replace(/%40/g, '@')}${topic ? `?subject=${encodeURIComponent(topic)}` : ''}`;
}

/** Display form of a stored phone: "+46 70 123 45 67" for Swedish E.164, otherwise unchanged. */
export function displayPhone(phone: string | undefined | null): string {
  const value = (phone ?? '').trim();
  return value ? formatSwedishMobile(value) : '';
}
