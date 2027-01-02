import { version } from '../package.json';

export const APP_VERSION = version;
// Only the most recent releases ship in the bundle; the full history lives
// in docs/CHANGELOG.md. Keep this list capped at 12 entries.
export const CHANGELOG: { version: string; date: string; changes: string[] }[] = [
  {
    version: '2.13.0',
    date: '2027-01-02',
    changes: [
      'Clearer sessions and balances: session cards now say how many places are taken and how many spots are left, full sessions are marked Full (with waitlist count), past sessions are marked Completed with no Add to calendar, and the Balance tab explains that unlisted players have 0 kr prepaid, how fees deduct, and how to top up. Players and Balance searches can be cleared from their empty states.',
    ],
  },
  {
    version: '2.12.6',
    date: '2027-01-02',
    changes: [
      'Update banner investigated end to end: it can appear before the new version has finished downloading, so Refresh now waits for the download to finish instead of giving up after a few seconds, and the banner says "Downloading update…" until it is ready. A stale update flag can also no longer trigger a surprise reload on a later release.',
    ],
  },
  {
    version: '2.12.5',
    date: '2027-01-01',
    changes: [
      'Fixed the Payments banner "Could not refresh public balances" that Retry could not clear: the public balances/cancellation counts were compared in a way that always looked out of date, so the app kept rewriting the whole payment book and failing. It now recognises up-to-date balances, publishes only the public counts when they change, Retry actually retries the refresh, and any failure shows its reason.',
    ],
  },
  {
    version: '2.12.4',
    date: '2027-01-01',
    changes: [
      'Update Refresh now actually lands on the new version: it activates the waiting update properly, and if iPhone stalls it clears the cached app shell and reloads fresh instead of landing back on the old version with the banner again. If a refresh ever lands old, the app retries the deep-clean automatically once.',
    ],
  },
  {
    version: '2.12.3',
    date: '2027-01-01',
    changes: [
      'Cleaner top bar: the workspace toggle now reads Tourney and Weekly instead of Tournaments and Weekly badminton, so the header has more breathing room, especially on phones. Page headings match; links and tournament names are unchanged.',
    ],
  },
  {
    version: '2.12.2',
    date: '2027-01-01',
    changes: [
      'Fixed the update banner Refresh button spinning forever on iPhone: it now reloads within a few seconds even if the service worker never takes control, instead of waiting indefinitely.',
    ],
  },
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
];

export const BUILD_DATE = CHANGELOG[0].date;
