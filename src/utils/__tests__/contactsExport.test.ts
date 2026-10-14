import { describe, expect, it } from 'vitest';
import type { Pair } from '../../types';
import {
  buildContactRows,
  buildSoloContactRows,
  buildContactsCsv,
  collectEmails,
  collectPhones,
  contactsCsvFilename,
  csvCell,
  emailsForBcc,
  phonesForClipboard,
} from '../contactsExport';

function pair(overrides: Partial<Pair> = {}): Pair {
  return {
    id: 'p1', teamName: 'Alice / Bob', tournamentId: 'cat-1', isActive: true, createdAt: '',
    player1: { id: 'a', name: 'Alice', phone: '+46701234567', email: 'Alice@Example.com' },
    player2: { id: 'b', name: 'Bob', phone: '+46729876543', email: 'bob@example.com' },
    ...overrides,
  };
}

describe('contact lists', () => {
  const pairs = [
    pair(),
    pair({
      id: 'p2', teamName: 'Cy / Di',
      player1: { id: 'c', name: 'Cy', phone: '073 000 00 01', email: 'cy@example.com' },
      // Duplicate of Alice's email in another category: listed once.
      player2: { id: 'd', name: 'Di', phone: '+46701234567', email: 'ALICE@example.com' },
    }),
    pair({ id: 'p3', teamName: 'Gone / Away', withdrawnAt: '2026-05-01', player1: { id: 'g', name: 'Gone', email: 'gone@example.com' } }),
    pair({ id: 'p4', teamName: 'Inactive', isActive: false, player1: { id: 'h', name: 'H', email: 'h@example.com' } }),
  ];

  it('collects deduplicated, normalised emails and phones, skipping withdrawn and inactive teams', () => {
    expect(collectEmails(pairs)).toEqual(['alice@example.com', 'bob@example.com', 'cy@example.com']);
    expect(collectPhones(pairs)).toEqual(['+46701234567', '+46729876543', '+46730000001']);
  });

  it('formats the clipboard payloads', () => {
    expect(emailsForBcc(pairs)).toBe('alice@example.com, bob@example.com, cy@example.com');
    expect(phonesForClipboard(pairs)).toBe('+46701234567\n+46729876543\n+46730000001');
  });
});

describe('csvCell', () => {
  it('quotes fields containing the delimiter, quotes or newlines', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
    expect(csvCell('a,b')).toBe('a,b');
  });

  it('guards against spreadsheet formulas', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(csvCell('\tTAB')).toBe("'\tTAB");
    expect(csvCell('=1;2')).toBe('"\'=1;2"');
  });

  it('leaves a pure phone number readable', () => {
    expect(csvCell('+46 70 123 45 67')).toBe('+46 70 123 45 67');
    expect(csvCell('+46 70 123 45 67 =x')).toBe("'+46 70 123 45 67 =x");
  });
});

describe('buildContactsCsv', () => {
  const rows = buildContactRows([
    pair({ paymentStatus: 'paid', paymentConfirmed: true }),
    pair({
      id: 'p2', teamName: '=HYPERLINK("x")', paymentStatus: 'paid',
      player1: { id: 'c', name: 'Åsa; Öberg', phone: '0730000001', email: 'asa@example.com' },
      player2: { id: 'd', name: 'Di' },
    }),
  ], (id) => (id === 'cat-1' ? "Men's Doubles - Intermediate" : id));

  it('has no payment column for editors (the default): no header, no values', () => {
    const csv = buildContactsCsv(rows);
    expect(csv).not.toContain('Payment status');
    expect(csv).not.toMatch(/Paid|Reported paid|Unpaid/);
    expect(csv.slice(1).split('\r\n')[0]).toBe('Category;Team;Player 1 name;Player 1 WhatsApp;Player 1 email;Player 2 name;Player 2 WhatsApp;Player 2 email');
  });

  it('starts with a UTF-8 BOM, uses ; and CRLF, and has the requested columns (admin / owner)', () => {
    const csv = buildContactsCsv(rows, { includePayment: true });
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('Category;Team;Player 1 name;Player 1 WhatsApp;Player 1 email;Player 2 name;Player 2 WhatsApp;Player 2 email;Payment status');
    expect(lines[1]).toBe("Men's Doubles - Intermediate;Alice / Bob;Alice;+46 70 123 45 67;Alice@Example.com;Bob;+46 72 987 65 43;bob@example.com;Paid");
    expect(lines[2]).toBe(
      `Men's Doubles - Intermediate;"'=HYPERLINK(""x"")";"Åsa; Öberg";+46 73 000 00 01;asa@example.com;Di;;;Reported paid`
    );
    expect(lines[3]).toBe('');
  });

  it('builds a safe file name', () => {
    expect(contactsCsvFilename('Spring Cup – Åre 2026!', new Date('2026-05-02T10:00:00Z'))).toBe('contacts-spring-cup-are-2026-2026-05-02.csv');
    expect(contactsCsvFilename('!!!', new Date('2026-05-02T10:00:00Z'))).toBe('contacts-tournament-2026-05-02.csv');
  });
});

describe('payment column in the CSV', () => {
  it('labels teams and waiting players Paid / Reported paid / Unpaid', () => {
    const teams = [
      pair({ id: 'p1', teamName: 'A', paymentStatus: 'paid', paymentConfirmed: true }),
      pair({ id: 'p2', teamName: 'B', paymentStatus: 'paid' }),
      pair({ id: 'p3', teamName: 'C' }),
    ];
    const solo = (id: string, extra: Record<string, unknown>) => ({
      id, tournamentId: 'cat-1', type: 'solo_registration' as const, status: 'approved' as const, teamName: id,
      player1: { name: id, phone: '+46701111111', email: `${id}@example.com` }, requester: { name: id },
      publicConsent: false, createdAt: '', updatedAt: '', ...extra,
    });
    const rows = [
      ...buildContactRows(teams, () => 'Open'),
      ...buildSoloContactRows([solo('Eve', { paymentStatus: 'paid', paymentConfirmed: true }), solo('Finn', { paymentStatus: 'unpaid' })], () => 'Open'),
    ];
    expect(rows.map((row) => row.payment)).toEqual(['Paid', 'Reported paid', 'Unpaid', 'Paid', 'Unpaid']);
    const csv = buildContactsCsv(rows, { includePayment: true });
    expect(csv).toContain('Payment status');
    expect(csv).toContain('(looking for a partner);Eve;');
    expect(csv.trim().split('\r\n')).toHaveLength(6);
  });
});
