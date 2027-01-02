# Changelog

Full release history. The app ships only the most recent entries
(`CHANGELOG` in `src/version.ts`); older releases live here so they do not
ride in the JavaScript bundle.

## 2.13.0 — 2027-01-02

- Capacity/status clarity: session detail spells out places taken and spots left, cards show a compact version, Full badge at capacity with waitlist context, Completed marker on past sessions and no Add to calendar there.
- Balance self-explanatory: unlisted players have 0 kr prepaid, session fees deduct from prepaid, top up by paying the organizer; Clear search on Players and Balance empty states.

## 2.12.6 — 2027-01-02

- Deep investigation of the UpdatePrompt Refresh loop (two-version reproduction in headless Chromium, live Vercel headers), fixing the remaining flaws it proved. Findings: the banner appears from version.json ~0.5s after reopen while no worker is installing/waiting yet (waiting worker ~2.7s on localhost, longer on a phone), because the first check ran before async registration finished so `registration.update()` was a no-op; a cache-busting `?refresh=` reload under the old worker is answered by its navigation fallback with the old shell (reproduced — that was the v2.12.2/v2.12.3 loop, and those taps never ran the v2.12.4 code); v2.12.4's staged activation and unregister/clear escalation both land the new version in Chromium. Fixes: `check()` awaits registration before `update()`; Refresh waits up to 60s for an installing worker to finish instead of escalating after ~4-8s, controllerchange wait raised to 10s, banner reads "Downloading update…" until a waiting worker exists; update attempts are timestamped and expire after 10 minutes (legacy untimestamped `pending` attempts are ignored) so a stale flag cannot auto-reload on a later deploy; `navigateFallbackDenylist` also excludes `?refresh=` for future workers; hashed `/assets/*` get immutable cache headers (live assets were `max-age=0, must-revalidate`). Live headers verified: `/` and `/index.html` `public, max-age=0, must-revalidate`, `/sw.js` `no-cache, no-store, must-revalidate`, `/version.json` `no-store`. Tests: installing-worker wait, downloading banner text, attempt expiry/legacy-pending, plus existing UpdatePrompt suite.

## 2.12.5 — 2027-01-01

- Fixed the Payments "Could not refresh public balances" banner that Retry could not clear. Root cause: `sameProjection` compared `JSON.stringify` of locally built `{name, amount}` / `{name, player, late}` against Firebase's key-ordered `{amount, name}` / `{late, name, player}`, so published balances/cancellations always looked stale and every snapshot triggered a whole-`weeklyMoney` transaction rewrite, revalidating the entire ledger/statuses and failing on any legacy entry. The banner Retry was also wired to the schedule board refresh, not the money publish. Now: canonical (sorted-key) projection comparison, publish only the `balances`/`cancellations` nodes via multi-path update (empty projection deletes the node), in-flight/attempt de-duplication, Retry republishes from the latest snapshot, and failures show the underlying reason. Regression tests in `src/weekly/useWeeklyMoney.test.tsx`.

## 2.12.4 — 2027-01-01

- Fixed UpdatePrompt Refresh reloading into the same old version (banner reappearing, footer unchanged on iPhone). Root cause: the generated worker is fine — it does listen for `SKIP_WAITING`, with `clientsClaim` and `cleanupOutdatedCaches` — but when detection came from version.json with no waiting worker yet, Refresh plain-reloaded, and the old worker's navigation fallback (`navigateFallback: index.html`) answered with the precached old shell; the 4s cache-busting fallback was likewise intercepted by that fallback, and the `badminton-update-reloaded` session flag was set but never read. Refresh is now staged (`src/components/UpdatePrompt.tsx`, helpers in `src/utils/appUpdate.ts`): `registration.update()`, wait/poll for the waiting worker, post `SKIP_WAITING`, reload on `controllerchange`; on any stall (or no waiting worker) it unregisters all service workers and deletes all caches, then cache-busting reloads, so no worker can serve the stale shell (PWA reinstalls on load, user data untouched). The attempt target is recorded; if a reload still lands old, the next load auto-escalates to the clear-and-reload once per session without another tap, and a successful update clears the flags so the banner cannot loop. Tests: escalation on controllerchange timeout, version.json-only path clearing instead of plain reload, auto-escalate-once on load, flag cleared after success, `clearServiceWorkerAndCaches` unit test. Clients on v2.12.2 do not have the escalation code: dismiss the banner, swipe-close the app fully and reopen (repeat once if the banner returns); last resort is clearing Safari website data for the site.

## 2.12.3 — 2027-01-01

- Renamed the workspace toggle labels for a cleaner, roomier header: "Tournaments" -> "Tourney" and "Weekly badminton" -> "Weekly" (`src/components/WorkspaceNav.tsx`), with matching prominent headings (HomeHeader brand text, HomePage `<h1>`, WeeklyPage `<h1>` and aria/share titles). Routes, URLs, data and in-screen tournament terminology (tournament names, "Create tournament", "Register Teams" etc.) are unchanged. New `WorkspaceNav.test.tsx` asserts the short labels and that the old long labels are gone.

## 2.12.2 — 2027-01-01

- Fixed UpdatePrompt Refresh hanging forever on iOS Safari: `refresh()` awaited `updateSW(true)`, whose promise only settles on `controllerchange`, which may never fire for a waiting worker on iOS — and the version.json detection path hit the same branch even with no waiting worker. Refresh now races controllerchange/SKIP_WAITING against a 4-second timeout, then force-reloads with a cache-busting query preserving the hash route; version.json-only detection reloads directly; exactly-one-reload guard plus session flag. New tests: hanging updateSW falls back to hard reload once (fake timers), controllerchange success reloads once with no double-reload from the timeout, version.json-only path reloads without calling updateSW. Users stuck on the v2.12.1 prompt need one manual close/reopen.

## 2.12.1 — 2027-01-01

- Removed the "Archived sessions" link/section from the schedule UI entirely (admin and public), reclaiming the wasted row under the toolbar so the session browser follows the filters directly; `.wk-archived-link` styles deleted and the `canViewArchive` filter prop renamed `canViewUnfinished`. Archived sessions are no longer browsable in the schedule; the archive action, archived data and 7-day auto-delete are unchanged. Legacy `range=archived` URLs now land on Upcoming (`range=unpaid` still maps to Unfinished), and saving an archived session in the editor returns to Upcoming/Past. Tests: ScheduleFilters/WeeklyStartup assert no Archived segment or link, a new WeeklyStartup test covers legacy `range=archived` landing on Upcoming, mobileLayout asserts no `.wk-archived-link` CSS remains, and the mobile e2e asserts zero Archived buttons/link rows.

- Premium custom dropdown (`src/weekly/PremiumSelect.tsx`) replacing the native iOS select sheet for the venue and month schedule filters (desktop + mobile) and the player-directory skill-tier filter: rounded card menu with pop animation, venue colour badges (F/S/Su, Sundbyberg pink via `[data-venue]` court colours), checkmark on the selected option, count hints, 44px rows, backdrop + outside-tap/Esc close, and full listbox keyboard support (arrows/Home/End/Enter/Space/typeahead, focus returns to the button). URL/filter behaviour unchanged. Other form selects (session editor, payments, tournament forms) keep native controls for now. New `PremiumSelect.test.tsx` covers open/select/checkmark/badges, keyboard, Esc and outside-tap close; ScheduleFilters/WeeklyStartup/MemberDirectory tests updated to the custom control.

## 2.12.0 — 2027-01-01

- In-app update prompt: vite-plugin-pwa switched from `autoUpdate`/`skipWaiting` to prompt mode (`registerType: 'prompt'`, `injectRegister: false`, workbox `skipWaiting: false`), so a new deploy waits instead of silently swapping under open tabs. `src/components/UpdatePrompt.tsx` registers via `virtual:pwa-register`, shows a dismissible "New version available (vX.Y.Z) — Refresh" banner on `onNeedRefresh`, and Refresh activates the waiting worker and reloads once; dismissal lasts for the session. A build-emitted `/version.json` (never precached, `no-store` header along with `/sw.js` in `vercel.json`) is checked on load, on focus/visibility return, and every 30 minutes (`src/utils/appUpdate.ts`), covering tabs no service worker controls yet. Never auto-reloads, so scoring/forms are safe. Existing clients need one reload to pick up the prompt code itself; from then on updates announce themselves. Also: mobile schedule filters no longer hide behind a redundant "Filters" expand button — the venue dropdown is inline in the toolbar row beside New session, and in Past mode the month dropdown is inline below it (`src/weekly/ScheduleFilters.tsx`, toolbar grid `"range range" "filter action" "month month"`); search remains inline in the session browser. Regression tests updated to assert a single inline venue control and no Filters button. Also: the admin Archived segment is replaced by Unfinished (`src/weekly/unfinished.ts`) — non-archived, non-cancelled sessions with unpaid roster players (any date, badge shows count + kr owed) or past sessions with no shuttle count logged (badge "Shuttles not added"), most recent first, empty state "All finished 🎉"; `range=unfinished` in URL, legacy `range=unpaid` maps to it and `range=archived` still opens archived via a small "Archived sessions" link under the toolbar (archive action/data and 7-day deletion unchanged). Public toggle remains Upcoming/Past only.

## 2.11.2 — 2027-01-01

- Mobile regression tests so the v2.11.1 phone fixes cannot silently break again: `src/weekly/mobileLayout.test.ts` resolves effective CSS at 360/390/430px (brand logo visible in owner weekly + tournament headers, schedule toolbar grid areas with the range toggle on its own full-width row, tab-bar icons hidden with 44px targets, tournaments heading wraps, Stats search single border) — verified to fail 22/23 checks with the v2.11.1 CSS blocks removed. `e2e/mobile-weekly.spec.ts` renders Schedule/Past/Players/Stats/Tournaments/Login at 360/390/430px asserting no horizontal overflow, visible brand logo, and no toggle/filter overlap (21 checks, passing locally). Also compacted the mobile schedule toolbar: the filter wrapper is `display: contents` on phones so the Upcoming/Past/Archived toggle stretches full-width with equal buttons and Filters shares its row with repeat/New session, instead of shrink-wrapping with large empty areas.

## 2.11.1 — 2027-01-01

- Mobile UI audit and fixes (360/390/430px, headless Chromium screenshots + overflow scan; admin weekly header verified by CSS/structure since local mode has no owner session): owner weekly header and tournament app bar show the compact Shuttle Smashers logo again on phones (brand text hidden, logo kept, workspace toggle shrinks); schedule toolbar grid areas fixed so the Upcoming/Past/Archived toggle, Filters button, repeat/New session actions and filter panel each get their own row/area with no overlap; mobile filter button now reads "Filters" (plus venue/month) instead of repeating the period; weekly tab bar drops icons on small phones so Schedule/Players/Statistics/Payments fit; tournament heading actions wrap instead of overflowing at 360px; Stats Find me input no longer double-bordered. New `src/weekly/ScheduleFilters.test.tsx` covers the mobile toggle/filter structure.

## 2.11.0 — 2027-01-01

- Front door: root route (`src/App.tsx` `RootLanding`) renders the public WeeklyPage schedule for signed-out visitors instead of redirecting to sign-in; owner sign-in remains the header action on the public board, and signed-in managers/viewers keep their existing landing (workspace / tournaments). Deep links unchanged.
- Stats "Find me" (`src/weekly/PublicStats.tsx`, helpers in `src/weekly/publicStats.ts`): name search with canonical case/space-insensitive matching pins a summary of the matched player(s) — title, sessions, sessions remaining to the next title (top title shown as maxed) — and highlights their rows across attendance, skill-tier and cancellation lists. Attendance rows show next-title progress; tier labels show exact ranges (e.g. Court Legend 10–11 sessions, Real Shuttle Smasher 12+).
- Past visible/shareable: Upcoming/Past (Archived admin-only) is a visible segmented toggle on desktop and mobile (`src/weekly/ScheduleFilters.tsx`); WeeklyPage tab/range/venue/month/search/selected session live in URL search params (`?tab=stats`, `?range=past&month=2026-12&session=…`) so reload, Back and shared links restore the view, and the Share button copies the current view. Plain `#/weekly` still means the upcoming schedule.

## 2.10.0 — 2027-01-01

- Public Players view now matches the admin view as-is (`src/pages/WeeklyPage.tsx` passes `showStatistics` for public users too): Players by skill tier donut/legend, Session participation bands, and the Player directory with search, skill-tier filter and tier-grouped list, including per-player session counts. View-only for public — New player, tier editing and remove/restore stay gated on the admin save handler, and the Payments tab stays admin-only. No Firebase rules change needed: `weeklyClub` (sessions + members, the data these charts compute from) is already publicly readable unless the owner turns the Player directory public toggle off, which still hides the whole tab.
- Schedule UI unified for public and admin: Past is now an option in the schedule date filter for everyone (desktop dropdown and mobile filter panel), using the same session list + roster detail as admins, with the month, venue and search filters applying in Past mode. The separate public-only "Past sessions" section below the upcoming schedule from v2.9.0 is removed, along with `src/weekly/PastSessions.tsx` and its CSS; `src/weekly/pastSessions.ts` keeps only the month-filter helpers. Archived sessions remain admin-only.

## 2.9.2 — 2026-12-31

- Attendance ladder thresholds lowered at the owner's request: 1 First Smash, 2–3 Warming Up, 4 Regular, 5–7 Smash Enthusiast, 8–9 Disciplined Shuttler, 10–11 Court Legend, 12+ Real Shuttle Smasher (top, open-ended) (`src/weekly/publicStats.ts`). The owner's ranges overlapped at 10 and 12, so titles are treated as starting thresholds.

## 2.9.1 — 2026-12-31

- Attendance titles rebalanced at the owner's request: **Real Shuttle Smasher** is now the top, open-ended title at 16+ completed sessions in the last 3 months (was 5–7; the old 16+ "Shuttle Machine" is retired). Ladder: 1 First Smash, 2–3 Warming Up, 4 Regular, 5–7 Smash Enthusiast, 8–11 Disciplined Shuttler, 12–15 Court Legend, 16+ Real Shuttle Smasher (`src/weekly/publicStats.ts`).

## 2.9.0 — 2026-12-31

- Past weekly sessions are visible in the public view: a "Past sessions" section below the upcoming schedule on the group page (`src/weekly/PastSessions.tsx`), grouped by month with venue-themed cards (Sundbyberg pink included). Tapping a card opens the same roster detail as an upcoming session, with the same public visibility rules — no owner-only data (ledger, profit, editing) is exposed, and archived/trashed sessions stay owner-only.
- Past-session filters (`src/weekly/pastSessions.ts`): month dropdown listing only months present in the data with counts (newest first, spanning years), venue dropdown, and search by player, date or venue, with result counts, a clear-filters action and an empty state. Long histories show 12 at a time with "Show more".
- The owner's Past range gains the same month filter in the schedule toolbar; the public schedule no longer hides history behind the Upcoming/Past dropdown.
- Canonical player names (`src/utils/playerName.ts`): every save path (weekly roster add/edit via `checkName`/`reviseSession`, member directory, credit wallet, tournament registration and pair add/update) stores one consistent form — trimmed, single-spaced, title-cased per word segment (hyphens/apostrophes handled; initials like "AJ" and internal capitals like "McDonald" preserved). Identity matching was already case-insensitive (`playerKey`/`normalizeName`); roster, directory, stats and cancellation displays now also render the canonical form, so existing case variants in Firebase resolve to one person with one level without a destructive data migration. Stored spellings are rewritten the next time each record is saved.
- Public Stats tab for regular users: attendance titles from completed sessions in the last 3 months (1 First Smash, 2–3 Warming Up, 4 Regular, 5–7 Real Shuttle Smasher, 8–11 Disciplined Shuttler, 12–15 Court Legend, 16+ Shuttle Machine), players grouped by skill tier (view-only; editing stays admin), the session-insights overview/active-players views, and a cancellation leaderboard. The public schedule aside also shows Most active players and Skill tiers. Archived sessions are excluded from all public stats.
- Public cancellation counts: player-initiated cancellations were already recorded in the private ledger history; a counts-only projection (`weeklyMoney/cancellations`, name + total + late, no amounts/methods) is now published alongside public balances and shown as "Cancellation champions" (all time, late = under 24h). Admin removals are not counted. Owner can hide it via the new "Cancellation counts" public toggle. Requires deploying the updated `database.rules.json` (`firebase deploy --only database`); until then the card shows no counts and payment saves are unaffected (the projection is only written once it exists / via best-effort reconcile).
- Still admin/owner-only: Payments tab, ledger, fees owed, balances management, profit, shuttle inventory/stats, site visitors, tier/session editing, archived sessions. Public users get view-only stats with no admin actions.

## 2.8.0 — 2026-12-31

- Winners podium (dashboard `WinnerPodium`, spectator `SpectatorPodium`): each place card stacks medal icon, place label and the full pair name (wrapping, never truncated) instead of a row where the icon + label starved the name column to 2–3 letters.
- Venue time everywhere: stored event/session/match times are Stockholm wall-clock values; a new `parseVenueInstant` reads zone-less values as Stockholm time (zoned values as true instants) and is now used by the spectator date parts, starts-in countdown, event briefing, calendar (.ics) export, tournament cards/date tiles, match schedule times and the spectator "Updating" clock — all labelled Stockholm. Previously the spectator page parsed wall times in the device zone (09:00 shown as 04:30 from IST). Weekly session detail/agenda now show the Stockholm label visibly.
- State-aware top actions: before the draw the spectator "My next match" collapses to a one-line hint below the event facts; on a completed event it is hidden entirely; the completed parent dashboard leads with "Final results" (scrolls to Category Winners) and View Teams instead of Register Teams.

## 2.7.0 — 2026-12-28

- Undo last point in ScoringModal: snapshots sets + active set before every change while the modal is open (taps, swipe, keyboard, typing), so one "Undo last point" button (also Ctrl/Cmd+Z) reverts the last point and un-completes a set it finished, returning to that set. Disabled with no history; history resets on open and on match change (Save & Next), capped at 50 steps.
- Scoreboard display mode: header toggle on the spectator hub requests fullscreen on the scoreboard root, keeps the screen awake via `useWakeLock`, and scales type/cards up (`sp-display` CSS, 125% rem). Exiting via the toggle or Esc/fullscreen-exit turns it off; where fullscreen is refused (e.g. iOS Safari) the larger layout and wake-lock still apply.

## 2.6.0 — 2026-12-21

- Waitlist auto-promote prompt: removing a confirmed player from a weekly session now offers (modal, one tap) to promote the head of the waitlist into the freed spot when the roster drops below court capacity; chains to the next waitlisted player if another spot remains. No prompt for cancelled/archived/ended sessions, at-capacity rosters (extra places remain an explicit override), or empty waitlists. Logic in `src/weekly/waitlistPromotion.ts`; weekly players are name-only, so the promotion notice reminds the organizer to tell the player.
- PWA finished: dismissible, remembered install prompt (`src/components/InstallPrompt.tsx`, beforeinstallprompt; hidden when already installed or previously dismissed) and Workbox `navigateFallback` to the precached shell (API routes denylisted) so the installed app opens offline. Service worker/precache already existed via vite-plugin-pwa; precache stays lean (no large images).
- Courtside scoring: Screen Wake Lock while ScoringModal is open (`src/hooks/useWakeLock.ts`; re-requests on visibility return, no-op where unsupported/refused) and larger +/− tap zones (56px, 64px from sm) with matching grid columns.

## 2.5.2 — 2026-12-20

- "Spring test data" seed now tops up an existing "Spring Test" instead of skipping it by name: adds dummy teams by name up to 15 Men's Doubles + 15 Mixed Doubles, creates a missing category alongside existing ones if needed, preserves the tournament's date/venue/status and real teams (real teams don't count toward the 15, dummy seeding continues after existing seeds), and is idempotent on re-tap. Toast reports the added counts. "Spring agent test" behaviour unchanged.

## 2.5.1 — 2026-12-20

- Owner-only "Spring test data" button on the Tournaments home (`src/utils/springTestSeed.ts`, idempotent by name): creates "Spring Test" (Tourny Style, Men's Doubles + Mixed Doubles, 15 dummy teams each, left in registration) and "Spring agent test" (Men's Doubles Beginner, Men's Doubles Intermediate, Mixed Doubles; 16 dummy teams each, 4 groups of 4, top 2 advance, groups best-of-3 to 15 no-deuce, knockout best-of-3 to 21, third-place match) played through the real group/bracket engines to a champion per category. Dummy teams are clearly named (Dummy Men/Mixed, Agent Beginner/Intermediate/Mixed) and both events delete like any tournament.

## 2.5.0 — 2026-12-20

- New weekly venue Sundbyberg (pink 💅🏻) alongside Frescati and Sollentuna: selectable in the session editor, pink accent/tint in the session browser, fixture header, venue picker and capacity-by-venue usage, "Su" phone badge, court artwork in the fixture header. Venue list/labels centralised in `src/weekly/venues.ts`.
- Custom session starts: the custom date/time section now also has a Start day (weekday) picker that moves the date to the next occurrence of the chosen weekday; custom date + half-hour start time already existed. Regression tests for Sundbyberg creation on a custom Wednesday 19:30, weekday date math, and the Sundbyberg browser badge.

## 2.4.3 — 2026-12-19

- Player directory tier filter no longer jumps to the level just assigned; it stays on the selected dropdown option (e.g. Unassigned) until the user picks another. Regression test added.

## 2.4.2 — 2026-12-18

- lucide-react 0.577, eslint-plugin-react-hooks 7.1.1, eslint-plugin-react-refresh 0.5.8 (Dependabot #70). Fixed the 13 new lint findings properly: derived venue-search/user-management/weekly-schedule state instead of effect resets, render-time celebration adjustment, stable setter memo deps, plate-bracket dep extraction, dropped unpreservable handleGenerate memo, moved clearBadmintonLocalData out of ErrorBoundary; targeted disables only for event-handler Date.now purity false positives and the external bracket-sync effect.

## 2.4.1 — 2026-12-18

- Updated core libraries (Firebase, React, Vite and build/test tooling) to current versions for security and performance fixes.
- Dependency updates: minor/patch group plus firebase 13, vite 8, @vitejs/plugin-react 6, jsdom 31, with companion bumps (@firebase/rules-unit-testing 6, vite-plugin-pwa 2, vitest 5, tailwindcss 4.3). eslint-plugin-react-hooks/refresh held at 7.0.1/0.4.24 (newer rules flag existing code; revisit separately). Dependabot now ignores npm major updates (manual majors).

## 2.4.0 — 2026-12-18

- Public scoreboards now update with small per-match changes instead of republishing the whole tournament on every score.
- App errors are reported (redacted) so event-day failures can be diagnosed, and clearing local data no longer deletes unsynced changes.
- Faster, lighter installs: one app manifest, large images no longer precached, and a shorter in-app changelog.

## 2.3.1 — 2026-12-18

- Session managers can confirm up to two extra players per session, including waitlist promotions. Court lineups include the extra players.

## 2.3.0 — 2026-12-17

- Session fees and profit count current roster payments. Review excluded charges in Session payments.
- Owners can choose weekly admin defaults, individual permissions and what the group link shows.

## 2.2.1 — 2026-12-16

- Court costs now split contract and MATCHi clip-card time for each booking.

## 2.2.0 — 2026-12-16

- Explore player activity across a full year and open participation groups to see who played.
- Payments opens on prepaid balances. Filter session receipts by period and payment method.
- Organizers can record shuttle use by session. Owners can review court costs and profit.

## 2.1.9 — 2026-12-16

- The weekly schedule and payment details now load together while the live connection opens.

## 2.1.8 — 2026-12-15

- The group link now shows available prepaid credit in a searchable Balance tab and has roomier player lists.

## 2.1.7 — 2026-12-13

- Compare cancellations over the last three and six months.
- A badminton rally plays while the weekly schedule syncs.

## 2.1.6 — 2026-12-12

- Weekly badminton waits for the live roster, payment statuses and venue details before opening.

## 2.1.5 — 2026-12-12

- Faster weekly startup with a saved schedule on return visits and accurate loading states for club statistics.

## 2.1.4 — 2026-12-12

- Direct mobile workspace landing and private weekly cancellation tracking by player, reason and notice period.

## 2.1.3 — 2026-12-06

- Tournament setup keeps the chosen finals format and checks the schedule and courts.
- Score entry protects live teams, court availability and qualification. Public standings reflect withdrawals.

## 2.1.2 — 2026-12-06

- My next match on the public scoreboard remembers your pair and shares live opponents, rounds and court queues.

## 2.1.1 — 2026-12-05

- Live knockout draws with early scoring for confirmed opponents while other groups finish.

## 2.1.0 — 2026-12-05

- Weekly badminton management for club admins and owners, with read-only schedules and rosters for the group
- Court-inspired venue colours, an animated weekly header, and the club signature on the weekly board
- 2.0.0
- 2026-07-20
- Professional redesign: solid surfaces, single teal brand color, Archivo typeface, quiet backgrounds, and an emoji-free status system
- Duplicating a tournament now copies its court setup — copies previously had no courts until settings were re-saved
- Forfeits record walkover scores using the tournament’s real points-per-set and set count instead of hardcoded 21-0 × 2
- Group standings apply a head-to-head tiebreaker for two-way ties before set/point difference
- Wildcard qualification compares teams by per-match ratios so different group sizes are treated fairly
- Brackets with 17+ qualifiers generate distinct Round of 32/64 stages, fixing winner routing in deep draws
- Bye matches are flagged and excluded from player statistics
- Sync hardening: remote updates no longer swallow immediate local writes; pending writes flush on tab close and are persisted for replay if the connection drops
- Public registration blocks duplicate submissions for the same player or email
- Double-elimination losers bracket now resolves byes without stalling (format still in development)
- Centralized the 2-games-plus-tiebreaker scoring normalization that pages previously duplicated
- Removed roughly 2MB of unused images and dead theme-toggle components; compressed the organizer photo

## 10.1.3 — 2026-06-05

- Added Tourny Style playoff field sizing so uneven categories can advance best-next wildcard teams into fixed knockout brackets
- Added direct rank placement finals for one-group categories, including rank 1 vs 2 and rank 3 vs 4 placement matches
- Aligned organizer, public, print, final pool, and knockout qualification views around the same wildcard advancement rules

## 10.1.2 — 2026-06-03

- Polished Advanced Settings with a calmer compact header and fewer bulky summary cards
- Rebalanced General Information so event details, schedule, venue, and map fit cleanly without empty columns
- Aligned setup panel chips and fields for a cleaner tournament-day editing flow

## 10.1.1 — 2026-06-03

- Combined Event Details with Schedule & Venue into one compact setup panel so the map no longer creates empty space
- Clarified Tourny Style operations by showing category-level courts, groups, formats, and court names instead of global controls
- Fixed category court-name editing so custom courts like Court 6-9 stay editable and save correctly

## 10.1.0 — 2026-05-24

- Live Operations is now an action-first command console with readiness checks, recommended next actions, and per-court start controls
- Public registration and check-in now show event status, local pending request feedback, clearer confirmation references, and team search
- Self-service check-in now blocks already checked-in teams and duplicate pending check-in requests from the same device

## 10.0.9 — 2026-05-23

- Added server-authoritative match operations for safer start, complete, forfeit, and court release workflows
- Added tournament-scoped membership rules, public registration and check-in requests, and organizer approval handling
- Added a live operations console for tournament-day court flow, queue monitoring, quick scoring, and health blockers

## 10.0.8 — 2026-05-16

- Optimized the public participant follow page for mobile with a shorter event header and compact phone-only stats
- Added thumb-friendly mobile bottom tabs for Live, Teams, Tables, Games, and Results
- Improved completed-tournament mobile flow so the final podium appears immediately with Alerts and Refresh controls nearby

## 10.0.7 — 2026-05-16

- Added a polished final podium to the public participant follow page when tournament placements are resolved
- Upgraded the shared winners podium with a more visual champion-first layout for 1st, 2nd, and 3rd place
- Tourny Style public follow links now show completed category podiums from real match results

## 10.0.6 — 2026-05-16

- Polished the participant follow view into a roomier glass event board that matches the main app visual language
- Fixed cramped public header stats so team, group, live, and completed match counts no longer truncate on desktop
- Improved mobile participant layout with clearer status chips, event metadata, progress, and category summary spacing

## 10.0.5 — 2026-05-16

- Redesigned the public participant follow view into a clearer event board with stronger hierarchy, progress, categories, and match cards
- Added category-aware live, up-next, teams, standings, schedule, and results sections for Tourny Style handover readiness
- Participant match alerts now watch all child category tournaments when viewing a shared parent event link

## 10.0.4 — 2026-05-15

- Added a public no-login participant follow link for teams, groups, schedule, standings, live scores, and results
- Tourny Style public views now aggregate parent events with all child category tournaments
- Share cards, dashboard quick links, and printable QR codes now point participants to the public follow view

## 10.0.3 — 2026-05-14

- Desktop tournament sidebar now scrolls as one menu so Tourny Style category lists no longer hide Settings and tool links
- Tourny Style categories now support individual start times that sync to their child category tournaments
- Added true 2-game group scoring with 1-1 draws, draw-aware standings, and separate finals scoring for deuce/cap-30 knockout rules

## 10.0.2 — 2026-05-14

- Unified knockout finals around the Bracket Map / Road to the final structure for bracket and round-robin playoff formats
- Updated printable knockout output to use the same stage and wave map structure organizers see in-app
- Added E2E coverage for round-robin playoff finals rendering in the bracket-map structure

## 10.0.1 — 2026-05-14

- Existing tournaments with orphan knockout records now show a Reset Old Finals repair action before regenerating a bracket
- Added an E2E regression covering stale hidden knockout matches with no attached bracket

## 10.0 — 2026-05-14

- Added game-day withdrawal and forfeit workflows that preserve audit history while resolving pending matches
- Added controlled finals reset and bracket correction tools for safe live-tournament fixes
- Improved knockout generation, tree-style bracket display, Shuttle Smashers odd/even court defaults, and withdrawn-team eligibility
- Added Playwright coverage for reloads, mobile scoring, offline recovery, and tournament completion

## 9.6.4 — 2026-05-10

- Venue autocomplete suggestions now layer above the form feedback chips and are no longer clipped by glass panels
- Glass surface overlays now preserve rounded styling without blocking dropdowns and popovers

## 9.6.3 — 2026-05-10

- Restored richer glass surfaces across cards, headers, navigation, empty states, inputs, and tournament lists
- Added colored circular icon wells and warmer accent bars so the UI keeps the Shuttle Smashers personality without losing structure
- Reduced the global background wash so the badminton artwork and layered glass treatment show through more naturally

## 9.6.2 — 2026-05-10

- Single-elimination registration now advances directly to Knockout once two teams are registered
- Group standings now include recorded walkover/forfeit set and point totals so tiebreakers match saved scores
- Bulk match creation now rejects self-pair matches to prevent corrupt generated schedules
- Knockout generation now refuses to create a second bracket when bracket or knockout match data already exists

## 9.6.1 — 2026-05-03

- Knockout round-robin finals now use a cleaner finals board instead of the dense matchup matrix
- Final-pool matches are grouped into visual waves so each column reads like a playable event flow
- The next match, score actions, live standings, top-three preview, and match status states are easier to scan on the knockout screen

## 9.6.0 — 2026-05-03

- App-wide UX polish release: desktop sidebar, mobile navigation, category switcher, court operations, user management, scoring, and score history now use a cleaner production layout
- Court Management now has clearer live, ready, maintenance, schedule preview, and next-match states without changing scheduling logic
- User Management now has responsive directory rows, role legend badges, skeleton loading, clearer owner-only states, and grouped contact actions
- Scoring now has larger controls, clearer active-set treatment, kill-game-aware styling, and more readable conflict/error panels
- Score History now has a reusable action toolbar, cleaner audit filtering, and more scannable undo cards

## 9.5.2 — 2026-05-03

- Design-system polish pass: shared cards, headers, buttons, inputs, selects, badges, modals, toasts, and empty states now use calmer production styling
- Reduced heavy glass/shadow treatment on reusable primitives for cleaner tournament operations screens
- Improved focus, hover, disabled, and active states across shared controls for better accessibility and consistency

## 9.5.1 — 2026-05-02

- Top-level tournament format selection now only exposes event-ready formats: Pool Play to Bracket, Round Robin, and Single Elimination
- Double Elimination, Swiss Ladder, and Custom manual formats are hidden from product selectors until their full workflows are complete
- Single Elimination setup no longer shows group or qualifier controls and always saves with direct-bracket settings
- Legacy pool-to-round-robin-playoff tournaments open as Pool Play with round-robin knockout selected, keeping the working flow without a separate product promise

## 9.5.0 — 2026-05-02

- Phase 3 reliability: Dashboard now includes Tournament Health diagnostics for broken team, match, group, court, and bracket references
- Stale court locks can now be safely repaired from the dashboard without inflating matches-played counts
- Score entry now blocks stale modal saves when a match changes on another device before the organizer saves
- Role-scoped child Firebase writes are batched into atomic multi-location updates for event-day scorekeeper/editor sync paths
- Added regression coverage for tournament health checks, stale court repair, and score-conflict save blocking

## 9.4.0 — 2026-05-02

- Phase 1 hardening: role-gated registration, dashboard, share, and setup actions now hide or block controls for roles that should not use them
- Unsupported Double Elimination and Swiss Ladder formats are clearly marked unavailable until their full event flow is complete
- Public scoreboard and print links now sync from sanitized public tournament snapshots instead of private organizer collections
- Firebase rules now block anonymous reads of private tournament collections, score history, user profiles, and admin requests while allowing sanitized public snapshots
- Added CI, README safety docs, UI regression tests, snapshot privacy tests, and Firebase rules coverage for the public/private split

## 9.3.3 — 2026-05-02

- Scorekeeper role added for match-day score entry without tournament creation, setup, user, team, group-generation, court-admin, or announcement access
- Firebase sync now supports role-scoped write keys so scorekeepers only push tournament progression, match, court-release, and score-history records needed by scoring
- Firebase rules now cover scorekeeper access: no user management, no tournament create/delete/setup edits, and score-adjacent writes only

## 9.3.2 — 2026-05-02

- Role model clarified: Owner has full access, Admin manages tournaments without user management, Editor operates existing tournaments without create/delete/settings access, and Viewer remains read-only
- User Management role display now uses one shared role order so future role changes cannot drift between the legend and selector
- Firebase rules now prevent Editors from creating/deleting tournaments or changing setup fields while still allowing existing match-day operations

## 9.3.1 — 2026-05-02

- Critical fix: owner role changes now rewrite a complete Firebase-valid user profile instead of a partial role-only patch
- Legacy user profiles missing uid/contact/timestamp fields are repaired during role changes while preserving existing profile data
- Added auth store and Firebase rules coverage for owner role management so the user list cannot silently regress again

## 9.3.0 — 2026-05-02

- Tournament-day command center added to the dashboard with the next live/upcoming match and blocker checklist
- Score entry now has lifecycle history, court-safe release behavior, unsaved-change protection, and Save & Next for fast scoring
- Group overview, bracket knockout, and knockout round-robin scoring now share the same safer match-entry flow
- Court auto-scheduling now previews court/time assignments before writing them to matches
- Share links now lead with the public live scoreboard, organizer-only links are clearly labeled, and browser notifications only prompt after explicit opt-in
- Tournament settings Save no longer advances the tournament stage unless the organizer explicitly goes to registration
- Added regression coverage for score lifecycle history, invalid winner guards, court release safety, and Save & Next controls

## 9.2.1 — 2026-05-01

- Performance cleanup pass: pair registration now uses shared active-pair filtering and deterministic sorting
- Pair store bulk updates now skip no-op writes so unchanged check-in and seeding actions do not trigger unnecessary renders
- Template reads are now pure and no longer mutate persisted state during render
- Home page tournament/template derivations are memoized to reduce repeated sorting while editing tournament setup
- Added regression tests for pair ordering, no-op store writes, and template normalization

## 9.2.0 — 2026-05-01

- Create Tournament is now the full blueprint screen with format, scoring, court setup, and Tourny Style categories available before saving
- New tournaments create court records immediately and Tourny Style events create their category lanes before team registration begins
- Teams and Groups are now separate operational steps again, with Advanced Settings kept for deeper tournament maintenance

## 9.1.0 — 2026-05-01

- Registration now starts with a combined Setup & Teams workspace so format, scoring, courts, and readiness stay visible while teams are entered
- New and duplicated tournaments now open directly into Setup & Teams instead of sending organizers to the deeper settings page first
- Fresh Tourny Style events now ask for category lanes before allowing parent-level pair registration
- Added regression coverage for the registration setup panel, its edit-lock behavior, and the Tourny Style category guard

## 9.0.3 — 2026-05-01

- Knockout is now locked until group-stage matches are fully completed, with direct URL access blocked too
- Desktop sidebar, tournament stepper, and mobile bottom navigation now grey out locked knockout access with a clear reason
- Added stage-gate regression tests so incomplete groups cannot generate random knockout teams again

## 9.0.2 — 2026-05-01

- Pure Round Robin tournaments now complete from finished group results and award a full standings podium including 3rd place
- 3rd place is now always enforced for new bracket generation and setup saves, while round-robin formats award it from standings
- Round-robin playoff generation now includes every qualified team from each group, not only group winners
- Single Elimination now seeds its bracket directly from registered teams instead of requiring a group stage first
- Removed current format beta badges and added regression coverage for placement/status/format combinations

## 9.0.1 — 2026-05-01

- User Management now keeps the current owner profile visible when Firebase denies the full user-list read
- Owner sign-in now attempts to normalize legacy literal owner records into the database-rule-compatible admin + isOwner shape before user management loads
- Added regression coverage for permission-denied user-list reads

## 9.0 — 2026-05-01

- User Management now waits for the owner profile before subscribing to users, preventing false empty lists after role/profile refreshes
- The current owner remains visible if Firebase briefly returns an empty user-list snapshot during startup
- Added User Management regression tests for owner-profile readiness and empty initial snapshots
- Public spectator Firebase sync remains read-only, with public route and Firebase rules coverage for scoreboard/print data

## 8.3.4 — 2026-04-30

- Sidebar status badge and tournament stepper now derive progress from the selected category lane instead of trusting stale stored status
- Child categories with unplayed group matches can no longer appear as Completed while their own group stage is still 0/n
- Dashboard actions, progress, and parent category cards now use the same derived per-category status for consistent navigation cues
- Added regression tests for stale completed categories, group-stage readiness, knockout advancement, and resolved bracket completion

## 8.3.3 — 2026-04-30

- Finished category dashboards now replace the empty Upcoming Matches panel with a polished winners podium
- Tourny Style parent dashboard now shows completed category podiums and champion callouts per category
- Dashboard match counts and recent results now ignore automatic BYE matches so rows like "Team vs ?" do not appear
- Added shared placement helpers and regression tests for bracket, round-robin playoff, and displayable match summaries

## 8.3.2 — 2026-04-30

- Fixed knockout completion rules so a final score no longer marks the tournament complete while a required 3rd place playoff is still pending
- 3-team knockout brackets now auto-resolve 3rd place to the semifinal loser instead of creating an impossible one-sided playoff
- Legacy brackets with stale one-sided 3rd place placeholders are now ignored/self-healed in placement status and print output
- Added regression tests for 2-team finals, 3-team bye brackets, 4-team third-place playoffs, and legacy 3rd-place placeholders

## 8.3.1 — 2026-04-30

- Fixed React #185 crash on knockout pages after v8.3 by removing derived array getters from Zustand selectors
- Added a regression test to prevent array-producing store getters from being called inside React store selectors again
- Users should no longer need to clear local data after this update to open tournaments with existing persisted data

## 8.3 — 2026-04-30

- Tournament-day operations upgrade: conflict-aware auto scheduling now assigns upcoming matches to active courts and start times from Court Management
- Team check-in tracking added to standard and multi-category registration so admins can see who has actually arrived before starting groups
- Dashboard readiness panel now highlights check-ins, unscheduled matches, and active courts before they become tournament-day blockers
- Schedule times and court assignments now surface across dashboard, group stage, knockout, public scoreboard, and print views
- Schedule CSV export added, backed by regression tests for scheduler slot conflicts, check-ins, and schedule formatting

## 8.2 — 2026-04-30

- App-wide UI consistency pass: shared glass card/header/input styling now carries through the main tournament management flow
- Tourny Style category navigation redesigned: desktop sidebar now uses a clean vertical category list and mobile gets compact horizontal chips
- Multi-category registration category cards and active category summary were restyled to remove the loud gradient/emoji treatment and improve scanability
- Date and time controls now reserve enough width so values are not clipped on setup and tournament creation screens
- Dashboard, registration, group stage, knockout, courts, stats, announcements, share, score history, and user management pages now use a consistent professional page header treatment

## 8.1.2 — 2026-04-30

- Tournament Setup category builder redesigned with quick bundles, live status counts, richer category cards, tier controls, and reorder actions
- Tourny Style saving now validates active categories, required names, and duplicate category names before creating child tournaments
- Setup summary now reflects active category count for multi-category events

## 8.1.1 — 2026-04-30

- Header brand on HomePage is now a real home action: clicking the Shuttle Smashers logo/title returns to the main home view
- If the user is in the middle of the create/template flow, a confirmation prompt now protects them from accidentally discarding their draft before going home
- HomePage create-flow cancel actions now fully clear the in-progress draft instead of leaving stale form state behind

## 8.1 — 2026-04-30

- HomePage create-tournament flow redesigned again for better UX: wider desktop canvas, cleaner mobile stacking, stronger visual hierarchy, and a new live preview sidebar that keeps event mode, schedule, venue, and template context visible while editing
- Schedule inputs on the create flow were re-laid out so native date and time controls have enough room to fully display their values instead of clipping on laptop screens
- Event Mode cards were enlarged and clarified, while the unused Sport section was removed so the product stays focused on badminton-only tournament management
- Firebase sync now waits for authenticated readiness and for the first remote snapshots before reporting the app as synced, fixing the bug where tournaments looked empty immediately after login until a manual refresh

## 8.0 — 2026-04-30

- HomePage hero title spacing adjusted so descenders like the "g" in "Manager" no longer clip
- Create Tournament flow on HomePage redesigned with richer glass panels, clearer section grouping, and stronger visual hierarchy for template selection, event mode, scheduling, and venue setup
- Tournament Setup page received the same design language with a premium setup hero, softer surfaced cards, cleaner grouped controls, and a more polished save/action area
- Tournament creation now feels visually consistent from landing page entry to full setup editing, making this a full visual refresh release

## 7.5.10 — 2026-04-30

- HomePage visual design pass — new glass hero, richer spotlight card, calmer header treatment, and stronger button hierarchy for a more premium first impression
- Primary actions on HomePage were restyled with clearer color roles: Create is high-contrast dark, Hall of Fame gets a warm amber accent, and supporting actions sit on softer frosted surfaces
- Tournament Library now sits in a dedicated frosted panel with cleaner search/filter controls and more scannable tournament cards
- Tournament rows gained status icon tiles and softer depth so the page feels more intentional on both mobile and desktop

## 7.5.9 — 2026-04-30

- User Management now shows each user’s last login time plus joined date, with a quick summary of how many users were active in the last 30 days
- HomePage tournament cards were redesigned for mobile so status, venue, date, type, and actions no longer fight for the same narrow row
- Featured tournament card now uses wrap-friendly info chips for venue, date, and format, making the main screen easier to scan on phones
- HomePage cleanup: removed ref-based skeleton state tracking in favor of a simpler initial-sync check

## 7.5.8 — 2026-04-28

- A11y: ScoringModal +/- buttons now have descriptive aria-labels (e.g. "Increase Smashers Set 1 score") so screen readers announce which team and set the action targets — was previously just an unlabeled icon button
- A11y: Score number inputs gain aria-label per team/set; decorative Plus/Minus icons and the "—" separator now aria-hidden so SR users only hear the meaningful labels
- A11y: Validation errors region marked role="alert" + aria-live="polite" — score errors are announced when they appear instead of being silently rendered
- QA: 8 new component tests for ScoringModal (closed/open render, set count, kill-game show/hide, button labels, increment callback wiring, alert region, Save/Cancel handlers) — 104 → 112 tests passing
- Lint: 13 unused-var errors cleared (Badge/CardHeader/Match/uuidv4/slots/roleInfo/navigate/formatSetLabel/key/err) by removing dead imports/locals — touches AuthProvider, ParentDashboardView, useConflictDetection, useFirebaseSync, ArchivesPage, GroupStagePage, HomePage, KnockoutPage, ScoreHistoryPage, matchStore, doubleElimGenerator
- Lint: 16 explicit-any errors removed by switching to `unknown` (firebaseSanitize, adminRequestStore, lazyWithRetry, VenueSearch, KnockoutPage normalizeBracket) or proper types (LucideIcon in BottomNav/Layout, DeuceRule in TournamentSetupPage)
- Net lint count: 88 → 59 errors (−29) without changing any runtime behaviour

## 7.5.7 — 2026-04-28

- Merged stranded "four-role morning improvement pass" branch (claude/gracious-gauss-tCuHZ) that was stuck on v7.4.3
- ScoringModal extracted into shared component — removes ~170 lines of duplication between Group Stage and Knockout pages
- Mobile scoring: +/− buttons enlarged to 36px touch targets on small screens (sm:w-9 sm:h-9)
- Group standings memoized per group — avoids redundant recalculations on every render
- Bracket advance: pair-existence validation added — shows error toast if a team reference is invalid instead of silently corrupting the bracket
- Security: localStorage tournament data cleared on sign-out to prevent data leakage on shared devices
- Dashboard Quick Actions restructured into 3 tiers: primary stage-aware CTA, secondary 4-column tool grid (Courts/Stats/Scoreboard/Announce), compact tertiary utilities — Copy Spectator Link from v7.4.5 preserved as a tertiary action
- Tiebreaker terminology: "Kill Game" renamed to "Tiebreaker Game / 3rd Set Decider" throughout for clarity
- Tiebreaker points dropdown options include speed hint e.g. "3 points (fastest)"
- "Teams Advancing Per Group" renamed to "Teams Advancing to Knockout" with bracket consequence in each option label
- Number of Groups selector: Auto option now shows ~3 teams per group hint; help text below explains size/duration tradeoff

## 7.5.6 — 2026-04-28

- A11y: VenueSearch upgraded to a proper combobox/listbox — input gets aria-label, aria-autocomplete, aria-expanded, aria-controls, aria-busy; dropdown gains role="listbox" and each option role="option" with descriptive aria-label so screen readers announce "Sollentuna Rackethall, Stubbhagsvägen 6, Sollentuna" instead of just the icon
- A11y: Clear button label is now "Clear venue" (was just "Clear"); decorative MapPin / Loader icons marked aria-hidden so screen readers skip them
- Lint: ESLint config now respects underscore-prefixed names (`_`, `_t`, `_settings`, etc.) as intentional discards via argsIgnorePattern/varsIgnorePattern/caughtErrorsIgnorePattern/destructuredArrayIgnorePattern — eliminates 17 false-positive errors from idiomatic destructuring
- Cleanup: Removed dead imports across 5 files — UserRole (AuthProvider), CategoryConfig (CategoryRegistrationView), Match (KnockoutRoundRobinView), Badge + formatTournamentStatus (CategorySwitcher), and the unused isFuture local in TournamentStepper
- 7 new formatter tests for formatDateTime + formatDateRange (same-day, multi-day, fallback, missing-end, undefined input) — total now 104 passing (was 97)
- Net lint count: 109 → 86 errors (−23) without touching any runtime behaviour

## 7.5.5 — 2026-04-27

- A11y: ScoreboardPage notification toggles now have role="switch", aria-checked, and aria-label — screen readers announce them correctly
- A11y: PairRegistration edit/remove icon buttons gained per-pair aria-labels (e.g. "Edit pair Smashers"); both now use type="button" so a stray Enter doesn’t submit the surrounding form
- A11y: HomePage tournament rows are now reachable by Tab and activatable with Enter/Space (role="button" + tabIndex + onKeyDown + visible focus ring)
- A11y: TournamentSetup "Include 3rd place playoff" checkbox properly bound to its label via htmlFor/id
- Cleanup: Removed a leftover console.log in AuthProvider that fired on every fallback profile creation
- 6 new tests for validateMatchSets — empty input, 2-0 sweep, tied set, deuce-margin error, kill-game skip, kill-game cap (97 total tests passing)

## 7.5.4 — 2026-04-26

- Seamless deploys — no more "Failed to fetch dynamically imported module" error after pushes
- New lazyWithRetry helper wraps every lazy() route — when chunk hashes go stale, the app does a one-shot hard reload to fetch fresh bundles
- ErrorBoundary now detects ChunkLoadError specifically and reloads automatically as a backup
- Service worker: skipWaiting + clientsClaim + cleanupOutdatedCaches so a new SW takes over open tabs immediately and drops stale precache entries
- sessionStorage flag prevents reload loops — recovers exactly once per session, then falls through to the normal error UI if something else is broken

## 7.5.3 — 2026-04-26

- VenueSearch switched from Nominatim → Photon (komoot OSM geocoder, purpose-built for typeahead) — noticeably faster, no rate-limit headaches
- Address format: stored as "Place, Street House#, Suburb" (e.g. "Sollentuna Rackethall, Stubbhagsvägen 6, Sollentuna")
- Smarter parsing pulls name + street + housenumber + district/city from Photon GeoJSON properties
- Dropdown rows show place name (bold) over a muted "street + suburb" line for at-a-glance recognition
- Tightened debounce to 180ms (was 300ms), min 2 chars (was 3) — Photon handles typeahead bursts cleanly so we can be more aggressive
- Single-flight + LRU cache kept — re-typing prefixes still instant

## 7.5.2 — 2026-04-26

- Removed dark mode entirely — app is light-mode only, no toggle anywhere
- Deleted ThemeToggle and FloatingThemeToggle components, stripped imports + JSX usages from HomePage, LoginPage, ArchivesPage, LeaderboardPage, ProfilePage, ScoreboardPage, UserManagementPage, Layout
- themeStore reduced to a no-op shim that always returns light and strips any leftover dark class on import (back-compat for persisted state)
- Inline FOUC script in index.html now strips the dark class and clears the persisted theme key
- Top bar transparency fix — HomePage header and Layout mobile top bar dropped their bg-white classes; backdrop-blur stays for readability. Image now shows through from top to bottom of the viewport

## 7.5.1 — 2026-04-26

- AppBackground now uses the same low-poly smash illustration as Hall of Fame — colors push through dark overlay cleanly (the dark rackets photo was effectively invisible in dark mode because dark-on-dark)
- Same overlay strength as HoF (white/82 light, slate-950/82 dark) so every page has the same lovely tone the user wanted
- Image anchored object-right so the player figure sits on the right side, leaving the left clear for content
- Removed Hall of Fame page’s separate hero band — AppBackground covers it consistently now

## 7.5.0 — 2026-04-26

- New <AppBackground /> component — single source of truth for the badminton-photo background, applied app-wide
- Wired into HomePage, Layout (covers Dashboard / Setup / Groups / Knockout / Courts / Stats / etc.), ProfilePage, ArchivesPage, UserManagementPage
- Tuned overlay so the photo is actually visible: white/85 in light mode, slate-950/55 in dark mode (~45% photo visibility)
- Dark mode is now the default theme — applied via inline script in index.html before React mounts so there is no flash of light theme on cold load
- Hall of Fame keeps its own player-smash hero band on top of the global background — best of both worlds

## 7.4.9 — 2026-04-26

- HomePage hero simplified — title is now "Tournament Manager" (centered)
- Removed the "Shuttle Smashers · Spring 2026" pill chip
- Removed at-a-glance stats row (Live now / Upcoming / Completed / Players)
- Action buttons moved up under the title with consistent secondary styling — only Create Tournament keeps the primary blue, Use Template / Hall of Fame / History all share the same secondary look (Crown icon stays amber for visual cue)
- Dropped the duplicate buttons row that was sitting lower in the page
- Cleanup: dropped StatCard helper, unused stat computations, and unused lucide imports (Sparkles, Users)

## 7.4.8 — 2026-04-26

- HomePage background extended from a top hero band to the entire page — fixed-position photo with subtle parallax as you scroll
- Same tone-down overlay (white/82 light, slate-950/78 dark) so the photo never feels bright
- Removed unused assets: badminton-hero.svg (replaced by photo) and the dreamstime-watermarked female-player webp

## 7.4.7 — 2026-04-26

- Hall of Fame (LeaderboardPage) hero now features the geometric smash illustration as a backdrop with a strong tone-down overlay (white/82 light, slate-950/82 dark)
- Hall of Fame heading restyled — Champions pill, larger black title, fade-to-content seam
- Renamed istockphoto-466766434-612x612.jpg → player-smash.jpg for clean imports
- Skipped the dreamstime-watermarked female-player webp — recommend replacing with a licensed copy or a clean alternative before using

## 7.4.6 — 2026-04-26

- New badminton photo background on Login + Home pages (rackets/shuttlecocks on a dark mat)
- Login: replaced abstract SVG hero with the photo + soft left-to-right slate vignette so the title stays readable
- Login: removed brand emojis on tagline, swapped tagline to "Sign in to manage your tournaments"
- Home: hero band uses the photo with a strong tone-down overlay (white/82 in light, slate-950/78 in dark) so the page never feels too bright; subtle dot grid + fade-to-content keeps the transition natural

## 7.4.5 — 2026-04-26

- Pre-tournament review pass — 10 fixes from PM + UX agent reviews
- Dashboard: Copy Spectator Link button (one-click WhatsApp/SMS share)
- Dashboard: Registration progress banner — "N teams registered, M more recommended"
- Courts: "Mark all available" admin action — fast post-tournament reset (skips in-use courts)
- BottomNav: emojis replaced with Lucide icons for consistent icon system
- Toast z-index lifted above modals (z-110) so confirms always visible
- EmptyState: better contrast (slate-500 icon on slate-100 + ring) — WCAG-ok in light mode
- globals.css: prefers-reduced-motion respected — pulses/animations stop for users with motion sensitivity
- ScoreboardPage 404: now shows a Back to Home button (was a dead-end on mobile)
- 3 new tests: forfeit walkover-sets regression, completeMatch-on-missing-id no-op, idempotent forfeit on completed match
- 91 unit tests total (up from 88)
- Historical note: Firebase Security Rules were not yet versioned here; current releases now include database.rules.json and emulator coverage

## 7.4.4 — 2026-04-26

- VenueSearch faster: 300ms debounce (was 650), single-flight (in-flight requests aborted on new keystroke)
- In-memory cache for repeated/prefix queries — re-typing is instant
- Concise venue labels: dropdown shows "Place name" + "Suburb 43"; selection stores just "Suburb 43"
- Smarter address parsing — uses suburb / neighbourhood / city plus postcode tail (Swedish-style)

## 7.4.3 — 2026-04-26

- HomePage redesign — softer hero with primary gradient, blob accents, and a subtle dot grid (no longer plain white)
- Removed tagline "Smash it. Win it. Own the court." and the "Signed in as..." line per user request
- Added at-a-glance stats row: Live now, Upcoming, Completed, Players (auto-derives from tournaments + pairs)
- Featured tournament card — surfaces the live or next-upcoming event with a clear "Happening now" / "Up next" pill
- Spring 2026 chip below the brand pill, light backdrop-blur on top bar feels modern
- Stat cards use accent-tinted icon tile (primary/emerald/amber/purple) for visual hierarchy

## 7.4.2 — 2026-04-26

- Fix: Modal not centered on screen — was anchoring to a parent containing block created by animate-fadeIn keyframes ending with transform: translateY(0)
- Modal now renders via React Portal at document.body, fully escaping parent transforms/filters/will-change
- CSS keyframes (fadeIn, slideIn, slideUp, scaleIn) now end with transform: none so animated parents never create containing blocks for fixed descendants
- HomePage redesigned — single light flow, dropped the dark hero image, sticky transparent top bar, organizers/about footer styled to match
- Sidebar cleanup — removed bottom user card and verbose sync row; account links extend the main nav menu, footer is one compact theme + sync-dot + version row
- Browser tab title cleaned up (no emoji)

## 7.4.1 — 2026-04-26

- Fix: Format Picker cards invisible in dark mode (cards bg matched modal bg) — now use slate-700 with brighter borders + selected ring

## 7.4.0 — 2026-04-26

- Double Elimination format — algorithm + tests
- Swiss Ladder format — pairing engine with Buchholz / Sonneborn-Berger tiebreakers
- Both formats unlocked in Format Picker with setup guidance
- OpenStreetMap venue search (free, no API key) integrated into Create + Setup
- OSM map preview on Dashboard with Directions + Open links
- Tournament now stores venueLat/venueLon for geocoded venues
- 25 new unit tests covering DE bracket generation, advancement, GF reset, and Swiss pairing
- 88 total tests passing

## 7.3.1 — 2026-04-26

- OSM venue search + map preview (preview release in 7.4.0)

## 7.3.0 — 2026-04-26

- New Create Event flow — Tourny-style picker with mode, sport, dates, and times
- Event Mode chosen at creation: Shuttle Smashers (casual) or Tourny Style (multi-category)
- Tourny Style categories are now user-named — drop the rigid 9-combo grid
- Quick-add chips for common categories (Mens, Mixed, Womens, Open, tier-prefixed)
- Skill tier (Starter / Beginner+ / Intermediate / Open) is an optional cosmetic tag
- Format picker — choose Pool→Bracket, Round Robin, Pool→RR Playoffs, Single Elim, or Custom
- Double Elimination & Swiss Ladder are listed as Coming Soon
- Tournaments now support start date+time and end date+time, displayed on home cards
- Setup page restructured — Event Mode card up top, Categories card only for Tourny Style
- Backward compatible — all v7.0–v7.2 tournaments keep working with their preset categories

## 7.2.1 — 2026-04-21

- Tourny Style: Register Teams on a child category now redirects to the parent multi-category view
- Parent registration pre-selects the current category tab (via ?category= URL param)
- Clicking Add Pair on a category tab pre-checks that category in the form

## 7.2.0 — 2026-04-21

- Design pass — muted, professional palette across the app for tournament day
- HomePage: single neutral gradient overlay, cleaner hero typography, softer Hall of Fame button
- Empty search state now uses shared EmptyState component for consistency
- Dashboard: unified stat card palette (primary + slate), removed decorative emoji from headers
- Leaderboard: podium cards toned down — single-color tiers, lighter borders
- Knockout: champion banner and winners podium simplified — less gradient noise, still celebratory
- Tournament Setup: kill-game callout and section headers cleaned up
- Announcement banner: Pin icon replaces emoji, quieter typography
- CategoryRegistrationView: 2-color hero gradient instead of 3-color, softer shadow
- TournamentStepper: emerald completed color + better dark-mode ring contrast

## 7.1.0 — 2026-04-21

- Pre-tournament hardening — 15 fixes across scoring, match lifecycle, Tourny Style, permissions, and UI
- Courts auto-release on match complete/forfeit — no more stuck "in use" courts
- Block court → maintenance transition while a match is in progress
- Walkover/forfeit now records 21-0 sets so standings and points tally correctly
- Kill game / manual score entry now requires target points reached + deuce margin — rejects 5-3 "wins"
- Firebase sync: tournyStyleCategories & childTournamentIds arrays restored after read (fixes .filter crash)
- Tourny Style reconciliation — toggling categories on/off now adds/removes child tournaments correctly
- Disabling Tourny Style cascades: deletes all child pairs/matches/groups/courts/history/announcements
- Child court records now sync when parent court count or names change
- CategoryRegistrationView gated by canManageTeams / canManageGroups permissions
- CategorySwitcher: validates page suffix (no more UUID routing), hides on setup/share/history
- Duplicate Tournament now preserves Tourny Style config (categories kept, children recreated on save)
- Modal: Escape key closes, role="dialog" + aria-modal for accessibility
- localStorage bracket writes wrapped in try/catch — quota errors no longer crash knockout page
- Auto-reset active category tab if current one is removed

## 7.0.0 — 2026-04-21

- Tournament Categories ("Tourny Style") — optional skill-level and event-type categories per tournament
- Nine category combinations: Starter/Beginner+/Intermediate x Men's/Mixed/Women's Doubles
- Admin toggles categories in Setup — each category runs its own complete flow (registration → groups → knockout)
- Multi-category registration — register a pair in multiple categories at once
- Category Switcher — horizontal tab bar in sidebar and mobile to navigate between categories
- Parent Dashboard overview — aggregate stats and per-category progress cards
- Child tournaments hidden from Home — clean main list, category badge on parent cards
- Cascade delete — removing a parent tournament removes all category children
- Backward compatible — existing tournaments work exactly as before

## 6.3.2 — 2026-03-08

- Inline team editing — click pencil icon to edit team name, player names, phone, and skill level
- Edit available to all roles (admin, editor, viewer)
- Fix duplicate match completion notifications — removed direct call, hook handles all notifications
- Improved notification messages — includes group name or knockout stage (e.g. "Group A — Team1 vs Team2 — Team1 won")

## 6.3.1 — 2026-03-07

- Full-page 3D background — consistent visual style across hero, content, and footer
- Frosted glass content area with backdrop blur for a cohesive parallax effect

## 6.3.0 — 2026-03-01

- Fix kill game shown for Best of 3 — now only appears for Best of 2 sets

## 6.2.9 — 2026-03-01

- Fix role updates not taking effect — live profile listener now handles partial RTDB data
- Profile listener always active even if initial profile creation failed
- Admin role changes now reflected in real-time without requiring page refresh

## 6.2.8 — 2026-03-01

- Fix profile sync crash — sanitize undefined values (photoURL, email) before Firebase write
- Email sign-up users now get their profile created correctly in RTDB

## 6.2.7 — 2026-03-01

- Improved profile sync error handling — detailed console logs for diagnosing RTDB issues
- Profile creation now retries with write if initial read fails

## 6.2.6 — 2026-03-01

- Viewers can no longer change court assignments in group stage
- Court management actions (release, maintenance, activate) hidden for viewers

## 6.2.5 — 2026-02-28

- Profile page works when RTDB profile is unavailable — falls back to Firebase Auth data
- Name, email, provider, and sign-out visible on Profile even without synced database profile
- Phone number and admin access request available from Profile without RTDB profile
- Warning banner shown when profile is not fully synced with database

## 6.2.4 — 2026-02-28

- Fix user controls not showing for logged-in users when RTDB profile is unavailable
- Profile button, sign-out, and notification bell now visible even if appUser is null
- Layout sidebar user card falls back to Firebase Auth user when RTDB profile missing
- Signed-in-as text on home page shows Firebase Auth name/email as fallback

## 6.2.3 — 2026-02-28

- Profile page accessible from tournament sidebar and mobile top bar
- Viewers can no longer edit or save scores — score buttons hidden for read-only users
- Fix display name missing after email sign-up — race condition with Firebase Auth resolved
- Score permission checks added to Group Stage, Knockout Bracket, and Knockout Round-Robin

## 6.2.2 — 2026-02-28

- Settings tab hidden from viewers and editors — only admins can see and access it
- Permission guard on Tournament Settings page — non-admins see Access Denied
- Admin request error handling improved — specific error messages instead of generic failure
- Duplicate admin request prevention — warns if a pending request already exists

## 6.2.1 — 2026-02-28

- Fix kill game not appearing in knockout stage when sets are tied 1-1
- Fix kill game not appearing in group stage for best-of-2 tournaments
- Removed incorrect total-points-equal check that blocked kill game display

## 6.2.0 — 2026-02-25

- Unified footer with 3D gradient background — organizers, about us, and dev signature in one section
- About Us section — community welcome message with contact info for new members
- Organizer contact links — clickable phone and email for Manjunath K
- Middle divider section with subtle 3D background between content and footer
- Two-column responsive layout — organizer photo left, about text right

## 6.1.0 — 2026-02-25

- Compact home page hero — logo moved to top-left, content visible without scrolling
- Streamlined header bar with brand, user controls, and sign-out in one row
- Hall of Fame page — clean podium-only view without stats clutter

## 6.0.0 — 2026-02-24

- Champions Hall of Fame — monthly tournament winners displayed with podium cards
- Tournament Type selection — Random Partner, Partner of Choice, Balanced Partner, or custom types
- Redesigned Leaderboard page with Hall of Fame + Leaderboard tabs
- Champions & Leaderboard button with golden gradient on home page
- Shuttle Smashers Organizers footer with organizer photos
- App developer signature — "Designed & Developed by Manjunath K"
- iOS PWA safe area fixes for notch/Dynamic Island and home indicator

## 5.2.0 — 2026-02-23

- Removed auto-admin — all new users get viewer role
- Admin request system — users can request admin access from Profile page
- Admin approval/denial in notification bell and User Management page
- Real-time role sync — approved users see role change instantly without refresh
- Updated info text for first admin setup via Firebase Console

## 5.1.1 — 2026-02-23

- Court Status control center — live NOW PLAYING / UP NEXT on dashboard
- Keyboard scoring — arrow keys for fast desktop score entry in all modals
- +/− buttons added to knockout scoring modals (previously input-only)
- Active set highlight ring in scoring modals
- Head-to-Head comparison — select two teams on stats page to see match history
- Expanded upcoming matches from 5 to 10 with court name display

## 5.1.0 — 2026-02-22

- Super 8 knockout format — Top 2 teams per group advance to quarter-finals
- Smart cross-pairing — group winners face runners-up from different groups
- Same-group teams placed on opposite bracket halves, can only meet in final
- Dynamic knockout format — auto-selects bracket mode for Super 8
- Fixed: Teams advancing setting was not being saved (always defaulted to 1)
- Fixed: Notification dropdown clipping in sidebar

## 5.0.0 — 2026-02-22

- Player skill categories — Beginner/Intermediate/Advanced badges on teams
- Spectator mobile view — replaces TV scoreboard with mobile-first live experience
- Live match tabs — Live, Standings, Schedule, Results views for spectators
- Follow-a-team — spectators can follow specific teams for personalized notifications
- Enhanced push notifications — per-type preferences, vibration, browser push support
- Auto match notifications — alerts when matches start or finish
- Fixed: Generate Bracket and Auto Generate Groups buttons now work correctly

## 4.0.0 — 2026-02-22

- Global player leaderboard across all tournaments
- Tournament announcements system with pinning
- Input validation & error prevention on all forms
- Confirm dialogs on destructive actions
- Export & share results via email/WhatsApp/CSV
- Dark mode toggle on all standalone pages
- Tournament duplication from past events
- Loading skeletons for smoother experience
- Code splitting & lazy loading for faster loads
- Automated test suite with 63 unit tests

## 3.0.0 — 2026-02-22

- User authentication - Google sign-in & email/password
- Role-based permissions - Admin, Editor, Viewer
- User management dashboard (now owner-only in current releases)
- Profile page with role info & permissions
- Route protection - login required for management
- Spectator views remain public (scoreboard, print)
- First user auto-promoted to Admin (removed in v5.2.0)

## 2.0.0 — 2026-02-22

- PWA support - install as app, works offline
- Live Scoreboard - spectator view for big screens
- Print-ready bracket & schedule with QR codes
- Undo/revert score changes with full history
- Browser notifications & audio alerts
- Multi-device conflict resolution
- Tournament history & archives
- Swipe gestures for mobile scoring
- Tournament sharing via link & QR code
- Version tracking system

## 1.0.0 — 2026-02-20

- Initial release - Shuttle Smashers Tournament
- Group stage with round-robin matches
- Knockout bracket and round-robin formats
- Kill game scoring system
- Dark mode support
- Firebase real-time sync
- Manual and auto group assignment
