import { version } from '../package.json';

export const APP_VERSION = version;
// Only the most recent releases ship in the bundle; the full history lives
// in docs/CHANGELOG.md. Keep this list capped at 12 entries.
export const CHANGELOG: { version: string; date: string; changes: string[] }[] = [
  {
    version: '2.12.1',
    date: '2027-01-01',
    changes: [
      'The Archived sessions link under the schedule toolbar is gone, so the session list starts right below the filters. Archived sessions are simply not browsable; archiving and the 7-day auto-delete work as before, and old archived links land on Upcoming.',
      'Dropdowns got a premium makeover: venue, month and skill-tier filters now open a rounded card menu in the app\'s own style — venue colour badges (Frescati tan, Sollentuna green, Sundbyberg pink), a checkmark on the current choice, and a smooth pop animation — instead of the grey iPhone system sheet.',
    ],
  },
  {
    version: '2.12.0',
    date: '2027-01-01',
    changes: [
      'New versions now announce themselves: when an update is ready, a banner offers Refresh instead of needing reloads to stumble onto the latest. It checks when you open the app, when you return to the tab, and every 30 minutes — and never reloads on its own, so a score or form in progress is safe. Dismiss it and it stays away for the session.',
      'Mobile schedule filters are one tap now: the venue dropdown sits directly in the toolbar (month dropdown joins it in Past), no redundant Filters button to expand first.',
      'Admins get an Unfinished tab instead of Archived: sessions with unpaid players or shuttles not logged, with reason badges. Archived sessions moved to a small link under the toolbar.',
    ],
  },
  {
    version: '2.11.2',
    date: '2027-01-01',
    changes: [
      'Mobile layout is now guarded by regression tests, so the logo, toggle and tab-bar fixes from the last release cannot silently break again. The mobile schedule toolbar is also compact now: the Upcoming/Past toggle stretches full width and Filters shares a row with New session.',
    ],
  },
  {
    version: '2.11.1',
    date: '2027-01-01',
    changes: [
      'Mobile fixes: the Shuttle Smashers logo is back in the top bar on phones, the Upcoming/Past toggle no longer overlaps the session buttons, and the duplicate filter label is gone.',
      'Full phone audit: tab bars, headers and heading buttons now fit small screens without crowding or sideways scrolling.',
    ],
  },
  {
    version: '2.11.0',
    date: '2027-01-01',
    changes: [
      'The front door is open: the main link now lands on the public schedule and stats instead of a sign-in wall. Owner sign-in stays in the header.',
      'Stats has a Find me search: type your name to see your attendance title and how many sessions to the next one. Tier labels show exact ranges.',
      'Upcoming/Past is a visible toggle, and the view lives in the link — share a link to Past sessions or Stats and it opens exactly there.',
    ],
  },
  {
    version: '2.10.0',
    date: '2027-01-01',
    changes: [
      'The Players tab is now the same for everyone: players by skill tier chart, session participation and the searchable player directory are public, view-only.',
      'The schedule is the same for public and admins too: Past sessions is an option in the schedule filter (with month, venue and search filters), instead of a separate section below.',
    ],
  },
  {
    version: '2.9.2',
    date: '2026-12-31',
    changes: [
      'Attendance titles are easier to climb: Court Legend now starts at 10 sessions and Real Shuttle Smasher, the top title, at 12+ sessions in the last 3 months. Disciplined Shuttler covers 8–9.',
    ],
  },
  {
    version: '2.9.1',
    date: '2026-12-31',
    changes: [
      'Attendance titles rebalanced: Real Shuttle Smasher is now the top title, earned at 16+ sessions in the last 3 months. The ladder is First Smash, Warming Up, Regular, Smash Enthusiast, Disciplined Shuttler, Court Legend, then Real Shuttle Smasher.',
    ],
  },
  {
    version: '2.9.0',
    date: '2026-12-31',
    changes: [
      'Past weekly sessions are now visible on the public group page, in their own section below the upcoming schedule.',
      'Filter past sessions by month or venue, or search by player, date or venue; long histories page in with Show more, and tapping a session opens its roster.',
      'Player names are saved in one consistent form everywhere, so "nishanth" and "Nishanth" are the same person with the same level.',
      'New public Stats tab: attendance titles (Regular, Real Shuttle Smasher, Disciplined Shuttler…), players by skill tier, session insights and who cancels most. Only payments and shuttles stay admin-only.',
    ],
  },
  {
    version: '2.8.0',
    date: '2026-12-31',
    changes: [
      'Winners podium cards now stack medal, place and full pair name, so winner names are never truncated to a few letters.',
      'Event, match and session times are always Stockholm (venue) time and labelled as such, whatever time zone your phone is in.',
      'Spectator and dashboard actions follow the event state: no "My next match" bar before the draw or after the event, and completed events lead with Final results instead of Register Teams.',
    ],
  },
  {
    version: '2.7.0',
    date: '2026-12-28',
    changes: [
      'Courtside scoring: an "Undo last point" button reverts the last point tapped — including un-finishing a set it completed.',
      'Scoreboard display mode: fullscreen with the screen kept awake and larger court cards, for a tablet or TV in the hall.',
    ],
  },
  {
    version: '2.6.0',
    date: '2026-12-21',
    changes: [
      'When a confirmed player drops out of a weekly session, the app now offers to promote the next waitlisted player into the freed spot in one tap.',
      'Installable app: an install prompt on supported phones, and the installed app opens offline courtside.',
      'Courtside scoring keeps the screen awake, with larger +/− tap zones for one-thumb use.',
    ],
  },
];

export const BUILD_DATE = CHANGELOG[0].date;
