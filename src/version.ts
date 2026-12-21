import { version } from '../package.json';

export const APP_VERSION = version;
// Only the most recent releases ship in the bundle; the full history lives
// in docs/CHANGELOG.md. Keep this list capped at 12 entries.
export const CHANGELOG: { version: string; date: string; changes: string[] }[] = [
  {
    version: '2.6.0',
    date: '2026-12-21',
    changes: [
      'When a confirmed player drops out of a weekly session, the app now offers to promote the next waitlisted player into the freed spot in one tap.',
      'Installable app: an install prompt on supported phones, and the installed app opens offline courtside.',
      'Courtside scoring keeps the screen awake, with larger +/− tap zones for one-thumb use.',
    ],
  },
  {
    version: '2.5.2',
    date: '2026-12-20',
    changes: [
      '"Spring test data" now tops up an existing Spring Test with 15 Men + 15 Mixed dummy teams, preserving real teams; tapping again adds nothing.',
    ],
  },
  {
    version: '2.5.1',
    date: '2026-12-20',
    changes: [
      'Owner-only "Spring test data" button on the Tournaments page creates the Spring Test dummy event (15 Men + 15 Mixed teams) and the fully played Spring agent test with champions in Beginner, Intermediate and Mixed.',
    ],
  },
  {
    version: '2.5.0',
    date: '2026-12-20',
    changes: [
      'New venue: Sundbyberg joins Frescati and Sollentuna for weekly sessions — in pink.',
      'Custom session starts now let you pick the start day of the week as well as the date and time.',
    ],
  },
  {
    version: '2.4.3',
    date: '2026-12-19',
    changes: [
      'Player directory now stays on the tier filter you selected when you assign a player a level, instead of jumping to that level.',
    ],
  },
  {
    version: '2.4.2',
    date: '2026-12-18',
    changes: [
      'Updated icon and code-quality tooling libraries, with small internal cleanups to venue search, knockout celebration, and weekly schedule loading.',
    ],
  },
  {
    version: '2.4.1',
    date: '2026-12-18',
    changes: [
      'Updated core libraries (Firebase, React, Vite and build/test tooling) to current versions for security and performance fixes.',
    ],
  },
  {
    version: '2.4.0',
    date: '2026-12-18',
    changes: [
      'Public scoreboards now update with small per-match changes instead of republishing the whole tournament on every score.',
      'App errors are reported (redacted) so event-day failures can be diagnosed, and clearing local data no longer deletes unsynced changes.',
      'Faster, lighter installs: one app manifest, large images no longer precached, and a shorter in-app changelog.',
    ],
  },
  {
    version: '2.3.1',
    date: '2026-12-18',
    changes: ['Session managers can confirm up to two extra players per session, including waitlist promotions. Court lineups include the extra players.'],
  },
  {
    version: '2.3.0',
    date: '2026-12-17',
    changes: [
      'Session fees and profit count current roster payments. Review excluded charges in Session payments.',
      'Owners can choose weekly admin defaults, individual permissions and what the group link shows.',
    ],
  },
  {
    version: '2.2.1',
    date: '2026-12-16',
    changes: ['Court costs now split contract and MATCHi clip-card time for each booking.'],
  },
  {
    version: '2.2.0',
    date: '2026-12-16',
    changes: [
      'Explore player activity across a full year and open participation groups to see who played.',
      'Payments opens on prepaid balances. Filter session receipts by period and payment method.',
      'Organizers can record shuttle use by session. Owners can review court costs and profit.',
    ],
  },
];

export const BUILD_DATE = CHANGELOG[0].date;
