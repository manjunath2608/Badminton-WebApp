import { describe, expect, it } from 'vitest';
import { displayPhone, mailtoLink, whatsappDigits, whatsappLink } from '../contactLinks';

describe('whatsappLink', () => {
  it('builds a wa.me link from digits of the E.164 number', () => {
    expect(whatsappLink('+46701234567')).toBe('https://wa.me/46701234567');
    expect(whatsappDigits('+46701234567')).toBe('46701234567');
  });

  it('normalises Swedish national input first', () => {
    expect(whatsappLink('070 123 45 67')).toBe('https://wa.me/46701234567');
  });

  it('adds an encoded prefilled text', () => {
    expect(whatsappLink('+46701234567', 'Hi Åsa! See you & bring shuttles.'))
      .toBe('https://wa.me/46701234567?text=Hi%20%C3%85sa!%20See%20you%20%26%20bring%20shuttles.');
  });

  it('accepts a valid foreign international number but not junk', () => {
    expect(whatsappLink('+44 7700 900123')).toBe('https://wa.me/447700900123');
    expect(whatsappLink('12345')).toBeNull();
    expect(whatsappLink('')).toBeNull();
    expect(whatsappLink(undefined)).toBeNull();
  });
});

describe('mailtoLink', () => {
  it('builds a mailto link and keeps the @', () => {
    expect(mailtoLink('alice@example.com')).toBe('mailto:alice@example.com');
  });

  it('encodes the subject', () => {
    expect(mailtoLink('a@b.se', 'Spring Cup & more')).toBe('mailto:a@b.se?subject=Spring%20Cup%20%26%20more');
  });

  it('rejects empty or unsafe addresses', () => {
    expect(mailtoLink('')).toBeNull();
    expect(mailtoLink('no-at-sign')).toBeNull();
    expect(mailtoLink('a@b.se?bcc=evil@x.se')).not.toContain('bcc=evil');
    expect(mailtoLink('a@b.se, c@d.se')).toBeNull();
  });
});

describe('displayPhone', () => {
  it('formats Swedish E.164 and leaves other values alone', () => {
    expect(displayPhone('+46701234567')).toBe('+46 70 123 45 67');
    expect(displayPhone('0701')).toBe('0701');
    expect(displayPhone(undefined)).toBe('');
  });
});
