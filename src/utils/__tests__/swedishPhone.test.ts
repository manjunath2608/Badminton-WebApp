import { describe, expect, it } from 'vitest';
import { formatSwedishMobile, formatSwedishPhoneInput, isValidSwedishMobile, normalizeSwedishMobile } from '../swedishPhone';
import { normalizeEmail, validateEmail } from '../email';

describe('normalizeSwedishMobile', () => {
  it.each([
    ['0701234567', '+46701234567'],
    ['070 123 45 67', '+46701234567'],
    ['070-123 45 67', '+46701234567'],
    ['070-1234567', '+46701234567'],
    ['(070) 123 45 67', '+46701234567'],
    ['070.123.45.67', '+46701234567'],
    ['  0701234567  ', '+46701234567'],
    ['+46701234567', '+46701234567'],
    ['+46 70 123 45 67', '+46701234567'],
    ['+46 (0)70 123 45 67', '+46701234567'],
    ['+46-70-123-45-67', '+46701234567'],
    ['0046701234567', '+46701234567'],
    ['0046 70 123 45 67', '+46701234567'],
    ['46701234567', '+46701234567'],
    ['46 70 123 45 67', '+46701234567'],
    ['0721234567', '+46721234567'],
    ['0731234567', '+46731234567'],
    ['0761234567', '+46761234567'],
    ['0791234567', '+46791234567'],
  ])('accepts %s', (input, expected) => {
    expect(normalizeSwedishMobile(input)).toEqual({ ok: true, e164: expected });
  });

  it.each([
    ['', 'required'],
    ['   ', 'required'],
    ['abc', 'valid Swedish mobile'],
    ['070 123 45 6a', 'valid Swedish mobile'],
    ['070 123 45 67 ext 2', 'valid Swedish mobile'],
    ['0701234+567', 'valid Swedish mobile'],
    ['701234567', 'Start the number with 07 or +46'],
    ['08 123 456 78', 'landline'],
    ['0812345678', 'landline'],
    ['031 123 456', 'landline'],
    ['+46 8 123 456 78', 'landline'],
    ['0711234567', 'prefix is not a Swedish mobile'],
    ['0741234567', 'prefix is not a Swedish mobile'],
    ['0751234567', 'prefix is not a Swedish mobile'],
    ['0771234567', 'prefix is not a Swedish mobile'],
    ['070123456', 'too short'],
    ['+46 70 123 45', 'too short'],
    ['07012345678', 'too long'],
    ['+46 70 123 45 678', 'too long'],
    ['+47 912 34 567', 'Only Swedish numbers'],
    ['+1 415 555 2671', 'Only Swedish numbers'],
    ['0047 91234567', 'Only Swedish numbers'],
  ])('rejects %j (%s)', (input, errorPart) => {
    const result = normalizeSwedishMobile(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.toLowerCase()).toContain(errorPart.toLowerCase());
  });

  it('handles null and undefined', () => {
    expect(normalizeSwedishMobile(undefined).ok).toBe(false);
    expect(normalizeSwedishMobile(null).ok).toBe(false);
  });

  it('exposes a boolean helper', () => {
    expect(isValidSwedishMobile('070 123 45 67')).toBe(true);
    expect(isValidSwedishMobile('08 123 456 78')).toBe(false);
  });

  it('formats E.164 numbers for display', () => {
    expect(formatSwedishMobile('+46701234567')).toBe('+46 70 123 45 67');
    expect(formatSwedishMobile('not a number')).toBe('not a number');
  });
});

describe('email validation', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Alice@Example.COM ')).toBe('alice@example.com');
    expect(validateEmail('  Alice@Example.COM ')).toEqual({ ok: true, email: 'alice@example.com' });
  });

  it.each(['first.last+tag@sub.example.co.uk', 'a@b.se', "o'brien@example.org"])('accepts %s', (email) => {
    expect(validateEmail(email).ok).toBe(true);
  });

  it.each(['', '   ', 'plain', 'a@b', '@example.com', 'a@@example.com', 'a b@example.com', 'a@exa mple.com', 'a@example..com', 'a..b@example.com', 'a@-example.com'])(
    'rejects %j',
    (email) => {
      expect(validateEmail(email).ok).toBe(false);
    }
  );

  it('asks for an email when empty', () => {
    expect(validateEmail('')).toEqual({ ok: false, error: 'Email is required' });
  });
});

describe('formatSwedishPhoneInput (live formatting)', () => {
  it.each([
    ['', ''],
    ['0', '0'],
    ['070', '070'],
    ['0701', '070 1'],
    ['0701234567', '070 123 45 67'],
    ['070-123 45 67', '070 123 45 67'],
    ['+46701234567', '+46 70 123 45 67'],
    ['+46 (0)70 123', '+46 70 123'],
    ['+4', '+4'],
    ['+46', '+46 '],
    ['08 123 456 78', '08 123 456 78'],
    ['abc', 'abc'],
  ])('formats %j as %j', (input, expected) => {
    expect(formatSwedishPhoneInput(input)).toBe(expected);
  });

  it('produces text the validator accepts', () => {
    expect(normalizeSwedishMobile(formatSwedishPhoneInput('0729876543'))).toEqual({ ok: true, e164: '+46729876543' });
    expect(normalizeSwedishMobile(formatSwedishPhoneInput('+46729876543'))).toEqual({ ok: true, e164: '+46729876543' });
  });
});
