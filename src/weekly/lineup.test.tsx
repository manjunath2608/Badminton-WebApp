import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CourtLineup } from './CourtLineup';
import { numberedCourts } from './courts';
import { draftLineup, isDayBefore, lineupMessage, validLineup } from './lineup';

const courts = [6, 7, 8, 9];
const names = Array.from({ length: 20 }, (_, i) => 'Player ' + (i + 1));
const session = {
  startsAt: '2032-11-26T18:00',
  venue: 'Frescati',
  courts: '6–9',
  players: 'A, B, C, D, E, F, a',
  waitlist: 'Waiting',
  duration: '2hrs',
  cancelled: false,
  revision: 1,
  notes: '',
};
const props = {
  session,
  id: 'fri',
  ownerId: 'owner',
  directory: [],
  otherSessions: [],
  venueCodes: { frescati: '1111#', sollentuna: '2222E' },
};
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('weekly court lineups', () => {
  it('recognizes numbered courts and requires real identifiers for sharing', () => {
    expect(numberedCourts('Courts 6–8, 8, 9')).toEqual(courts);
    expect(numberedCourts('4 courts')).toBeUndefined();
  });
  it.each(['similar', 'mixed', 'roster'] as const)(
    'fills each roster spot exactly once in %s mode',
    (mode) => {
      for (let count = 1; count <= 22; count++) {
        const players = [...names, 'Extra', 'Second'].slice(0, count);
        const groups = draftLineup(players, courts, [], mode);
        expect(validLineup(groups, courts, players)).toBe(true);
        const lengths = groups.map((g) => g.players.length);
        expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThanOrEqual(
          1,
        );
        if (count === 20) expect(lengths).toEqual([5, 5, 5, 5]);
      }
      expect(() =>
        draftLineup([...names, 'Extra', 'Second', 'Third'], courts, [], mode),
      ).toThrow();
    },
  );
  it('includes extra players in both venues and restores their court edits', () => {
    const first = { ...session, players: [...names, 'Extra'].join(', ') };
    const second = {
      ...session,
      venue: 'Sollentuna',
      courts: '1',
      players: 'A,B,C,D,E,F,G',
    };
    render(
      <CourtLineup
        {...props}
        session={first}
        otherSessions={[['second', second]]}
      />,
    );
    const toggle = screen.getByRole('button', { name: /court lineup/i });
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Player 1' }));
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Move Player 1 here' })[0],
    );
    const preview = () =>
      (screen.getByLabelText('WhatsApp message') as HTMLTextAreaElement).value;
    const message = preview();
    expect(message).toContain('Extra');
    expect(message).toContain('Player 11, Player 1');
    expect(message).toContain('A, B, C, D, E, F, G');
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    expect(preview()).toBe(message);
  });
  it('uses the directory to group similar levels or spread levels across courts', () => {
    const players = ['A', 'B', 'C', 'D'];
    const directory = players.map((name, i) => ({
      name,
      tier: i % 2 ? 'L1' : 'L7',
      sessions: 0,
    }));
    expect(
      draftLineup(players, [6, 7], directory, 'similar').map((g) => g.players),
    ).toEqual([
      ['B', 'D'],
      ['A', 'C'],
    ]);
    expect(
      draftLineup(players, [6, 7], directory, 'mixed').map((g) => g.players),
    ).toEqual([
      ['B', 'C'],
      ['D', 'A'],
    ]);
    expect(
      draftLineup(players, [6, 7], directory, 'roster').map((g) => g.players),
    ).toEqual([
      ['A', 'B'],
      ['C', 'D'],
    ]);
  });
  it('highlights tomorrow according to Stockholm local dates across clock changes', () => {
    expect(isDayBefore('2026-03-30T18:00', new Date('2026-03-28T23:01Z'))).toBe(
      true,
    );
    expect(isDayBefore('2026-10-26T18:00', new Date('2026-10-25T23:01Z'))).toBe(
      false,
    );
  });
  it('shares the edited roster, restores swaps, and rebuilds after a roster change', () => {
    const view = render(<CourtLineup {...props} />);
    const toggle = screen.getByRole('button', { name: /court lineup/i });
    if (toggle.getAttribute('aria-expanded') === 'false')
      fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'A' }));
    fireEvent.click(screen.getByRole('button', { name: 'F' }));
    const message = () =>
      (screen.getByLabelText('WhatsApp message') as HTMLTextAreaElement).value;
    const text = message();
    expect(text).toBe(
      [
        'Friday’s Line up is ready - we play at Frescati rackethall 18:00 - Courts 6,7,8,9 - Entrance 1111#',
        '*Court 6:*\nF, B',
        '*Court 7:*\nC, D',
        '*Court 8:*\nE',
        '*Court 9:*\nA',
      ].join('\n\n'),
    );
    expect(text).not.toContain('Waiting');
    expect(
      new URL(
        (
          screen.getByRole('link', {
            name: 'Open WhatsApp',
          }) as HTMLAnchorElement
        ).href,
      ).searchParams.get('text'),
    ).toBe(text);
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    expect(message()).toBe(text);
    fireEvent.click(screen.getByRole('button', { name: 'A' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Move A here' })[0]);
    expect(message()).toContain('*Court 6:*\nF, B, A');
    view.rerender(
      <CourtLineup {...props} session={{ ...session, players: 'A, B, New' }} />,
    );
    expect(message()).toContain('New');
    expect(message()).not.toContain('F, B');
    expect(screen.getByRole('status').textContent).toMatch(/roster changed/);
  });
  it('uses the booked courts and weekday when a fifth court is added', () => {
    const groups = [6, 7, 8, 9, 10].map((court) => ({
      court,
      players: ['Player ' + court],
    }));
    const message = lineupMessage([
      {
        session: { ...session, startsAt: '2032-11-28T10:00' },
        groups,
        code: '1111#',
      },
    ]);
    expect(message.split('\n')[0]).toBe(
      'Sunday’s Line up is ready - we play at Frescati rackethall 10:00 - Courts 6,7,8,9,10 - Entrance 1111#',
    );
    expect(message.endsWith('*Court 10:*\nPlayer 10')).toBe(true);
  });
  it('combines simultaneous venues using their own codes and saved court assignments', () => {
    const other = {
      ...session,
      venue: 'Sollentuna',
      courts: '6,7',
      players: 'Ada, Bo',
    };
    localStorage.setItem(
      'weekly-lineup:["owner","second"]',
      JSON.stringify({
        mode: 'roster',
        groups: [
          { court: 6, players: ['Bo'] },
          { court: 7, players: ['Ada'] },
        ],
      }),
    );
    const view = render(
      <CourtLineup {...props} otherSessions={[['second', other]]} />,
    );
    const toggle = screen.getByRole('button', { name: /court lineup/i });
    if (toggle.getAttribute('aria-expanded') === 'false')
      fireEvent.click(toggle);
    const message = () =>
      (screen.getByLabelText('WhatsApp message') as HTMLTextAreaElement).value;
    expect(message().match(/18:00/g)).toHaveLength(1);
    expect(message().match(/Line up is ready/g)).toHaveLength(1);
    expect(message()).toContain(
      '\n\nSollentuna - Courts 6,7 - Entrance 2222E\n\n*Court 6:*\nBo\n\n*Court 7:*\nAda',
    );
    expect(message()).not.toMatch(/November|2032/);
    const combined = message();
    fireEvent.click(screen.getByRole('checkbox', { name: /simultaneous/ }));
    expect(message()).not.toContain('Sollentuna');
    fireEvent.click(screen.getByRole('checkbox', { name: /simultaneous/ }));
    expect(message()).toBe(combined);
    view.rerender(
      <CourtLineup
        {...props}
        id="second"
        session={other}
        otherSessions={[['fri', session]]}
      />,
    );
    expect(message()).toBe(combined);
    view.rerender(
      <CourtLineup
        {...props}
        otherSessions={[['second', other]]}
        venueCodes={{ frescati: '1111#' }}
      />,
    );
    expect(screen.queryByRole('link', { name: 'Open WhatsApp' })).toBeNull();
    expect(
      screen.getByText(/Entrance code unavailable for Sollentuna/),
    ).toBeTruthy();
  });
});
