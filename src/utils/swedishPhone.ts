/**
 * WhatsApp number validation and normalisation. Swedish numbers get friendly handling;
 * numbers from any other country are accepted in international form.
 *
 * Swedish input (spaces, dashes, dots and parentheses are ignored):
 *   070 123 45 67 · 070-123 45 67 · (070) 1234567
 *   +46 70 123 45 67 · +46 (0)70 123 45 67 · 0046 70 123 45 67 · 46 70 123 45 67
 * must be a Swedish MOBILE number (prefixes 070, 072, 073, 076, 079; 071 is unallocated and
 * 074/075 are mostly M2M / IoT ranges; landlines such as 08 or 031 are rejected because
 * WhatsApp needs a mobile). Output is "+46" followed by the 9-digit national number.
 *
 * Any other country: type it with "+" or "00" and the country code, e.g.
 *   +44 7911 123456 · 0044 7911 123456 · +91 98765 43210 · +1 415 555 2671
 * It is accepted when it is a plausible E.164 number (8 to 15 digits, country code not
 * starting with 0) and stored as "+<digits>". We cannot know each country's national
 * format, so a number without "+"/"00" is always read as Swedish.
 */

export const MOBILE_PREFIXES = ['70', '72', '73', '76', '79'] as const;

const NATIONAL_MOBILE_LENGTH = 9; // e.g. 701234567 (without the trunk 0)

export const PHONE_FORMAT_HINT = 'e.g. 070 123 45 67, or +44 7911 123456 for another country';

/** E.164 allows at most 15 digits; below 8 digits there is no real mobile number. */
const INTERNATIONAL_MIN_DIGITS = 8;
const INTERNATIONAL_MAX_DIGITS = 15;

export type SwedishPhoneResult =
  | { ok: true; e164: string }
  | { ok: false; error: string };

const ALLOWED_CHARS = /^[+\d\s\-().]+$/;

export function normalizeSwedishMobile(input: string | undefined | null): SwedishPhoneResult {
  const raw = (input ?? '').trim();
  if (!raw) return { ok: false, error: 'WhatsApp number is required' };
  if (!ALLOWED_CHARS.test(raw) || raw.lastIndexOf('+') > 0) {
    return { ok: false, error: `Enter a valid WhatsApp number, ${PHONE_FORMAT_HINT}` };
  }

  const hasPlus = raw.startsWith('+');
  // "+49 (0)151 ..." / "+46 (0)70 ...": the bracketed trunk zero is not part of the international number.
  const unbracketed = hasPlus || raw.replace(/\D/g, '').startsWith('00') ? raw.replace(/\(0\)/, '') : raw;
  let digits = unbracketed.replace(/\D/g, '');
  let international = false;

  if (hasPlus) {
    international = true;
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
    international = true;
  } else if (digits.startsWith('46')) {
    // National numbers always start with the trunk 0, so a bare leading 46 is the country code.
    international = true;
  }

  let national: string;
  if (international) {
    if (!digits.startsWith('46')) {
      // Any other country: accept a plausible international number as typed.
      if (digits.length < INTERNATIONAL_MIN_DIGITS) {
        return { ok: false, error: `That number is too short, ${PHONE_FORMAT_HINT}` };
      }
      if (digits.length > INTERNATIONAL_MAX_DIGITS) {
        return { ok: false, error: `That number is too long, ${PHONE_FORMAT_HINT}` };
      }
      if (digits.startsWith('0')) {
        return { ok: false, error: `Enter the country code right after the +, ${PHONE_FORMAT_HINT}` };
      }
      return { ok: true, e164: `+${digits}` };
    }
    national = digits.slice(2);
    // "+46 (0)70 ..." keeps the trunk zero in brackets.
    if (national.startsWith('0')) national = national.slice(1);
  } else if (digits.startsWith('0')) {
    national = digits.slice(1);
  } else {
    return { ok: false, error: `Start a Swedish number with 07, or any other country with + and the country code, ${PHONE_FORMAT_HINT}` };
  }

  if (!national.startsWith('7')) {
    return { ok: false, error: 'That looks like a landline. WhatsApp needs a mobile number (07X…), or use + and the country code for another country' };
  }
  if (!(MOBILE_PREFIXES as readonly string[]).includes(national.slice(0, 2))) {
    return { ok: false, error: 'That prefix is not a Swedish mobile number. Use a number starting with 070, 072, 073, 076 or 079' };
  }
  if (national.length < NATIONAL_MOBILE_LENGTH) {
    return { ok: false, error: `That number is too short for a Swedish mobile, ${PHONE_FORMAT_HINT}` };
  }
  if (national.length > NATIONAL_MOBILE_LENGTH) {
    return { ok: false, error: `That number is too long for a Swedish mobile. From another country, start with + and the country code, ${PHONE_FORMAT_HINT}` };
  }

  return { ok: true, e164: `+46${national}` };
}

export function isValidSwedishMobile(input: string | undefined | null): boolean {
  return normalizeSwedishMobile(input).ok;
}

/** "+46701234567" -> "+46 70 123 45 67" (display only). Returns the input if not E.164 Swedish. */
export function formatSwedishMobile(e164: string): string {
  const match = /^\+46(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(e164);
  return match ? `+46 ${match[1]} ${match[2]} ${match[3]} ${match[4]}` : e164;
}

/**
 * Live formatting while the user types. Never rejects input; it only regroups digits:
 *   "0701234567" -> "070 123 45 67", "+46701234567" -> "+46 70 123 45 67".
 * Anything that is not clearly a Swedish number shape is returned with whitespace collapsed,
 * so the validator (not the formatter) stays the single source of truth for errors.
 */
export function formatSwedishPhoneInput(raw: string): string {
  const value = raw.trimStart();
  if (!value) return '';
  if (!/^[+\d\s\-().]*$/.test(value)) return value;
  const digits = value.replace(/\D/g, '');
  const group = (rest: string, sizes: number[]) => {
    const parts: string[] = [];
    let index = 0;
    for (const size of sizes) {
      if (index >= rest.length) break;
      parts.push(rest.slice(index, index + size));
      index += size;
    }
    if (index < rest.length) parts.push(rest.slice(index));
    return parts.join(' ');
  };
  if (value.startsWith('+')) {
    if (!digits.startsWith('46')) return `+${digits}`;
    const national = digits.slice(2).replace(/^0/, '');
    return national ? `+46 ${group(national, [2, 3, 2, 2])}` : '+46 ';
  }
  // Only mobile-shaped numbers are regrouped; anything else is left for the validator to explain.
  if (digits.startsWith('07')) return group(digits, [3, 3, 2, 2]);
  return value.replace(/\s+/g, ' ');
}
