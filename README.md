# Badminton Tournament Management

A React + Firebase tournament manager for club badminton events. It supports tournament creation, team registration, group-stage scoring, knockout brackets, court scheduling, announcements, live public scoreboards, print views, and role-based access control.

## Stack

- React 19 + TypeScript
- Vite + Tailwind CSS
- Zustand for local state
- Firebase Authentication
- Firebase Realtime Database
- Firebase rules unit tests
- Vite PWA

## Roles

| Role | Access |
| --- | --- |
| Owner | Full access, including user management and role changes |
| Admin | Create and manage tournaments, but no user management |
| Editor | Manage existing tournaments, teams, groups, courts, knockout, and scores |
| Scorekeeper | Enter and correct match scores only |
| Viewer | Read-only tournament access |

Owners are stored in Firebase as `role: admin` with `isOwner: true` for rules compatibility. The app normalizes that to the visible `owner` role.

## Supported Formats

Fully supported in the app flow:

- Pool Play -> Bracket
- Round Robin
- Single Elimination

Pool Play can use either a bracket playoff or a round-robin playoff from the knockout settings. The top-level format picker intentionally shows only event-ready formats.

Not exposed in the product UI:

- Double Elimination
- Swiss Ladder
- Custom manual format builder

The double-elimination and Swiss algorithms exist in the codebase as internal helpers, but their full UI flow, scoring progression, placement handling, and event-day experience are not complete yet.

## Local Development

```bash
npm install
npm run dev
```

Common commands:

```bash
npm run lint
npm run test:run
npm run test:rules
npm run build
```

`npm run test:rules` starts the Firebase Realtime Database emulator and requires Java.

## Firebase Setup

Create a `.env` file with the Vite Firebase variables:

```bash
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_DATABASE_URL=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
```

`.env` is ignored by git.

Deploy database rules:

```bash
firebase deploy --only database
```

Run rules tests before deploying rules:

```bash
npm run test:rules
```

### Weekly badminton

Owners land in **Weekly badminton** at `#/weekly/manage` and can switch to **Tournaments** in the top navigation. Club admins land at `#/tournaments` and can use the same workspace switch to manage weekly games. Other signed-in roles also land at Tournaments. The permanent group link `#/weekly` is read-only, including when an owner or club admin opens it.

The weekly workspace manages sessions, capacity, waitlists, player tiers, attendance statistics and payment reconciliation. Repeating a week copies bookings with empty rosters. Two-hour sessions default to 100 SEK per player. A session fee can be overridden. Direct payments and prepaid deductions are recorded in integer öre, and reversing a prepaid payment restores the original amount.

Firebase exposes the public schedule at `weeklyClub` and paid/unpaid flags at `weeklyMoney/statuses`. Club admins and owners may modify them and read the private ledger, prepaid balances and transaction history. The pre-import sheet fallback serves only schedule fields. Imported signups retain their roster without invented timestamps.

### Public Scoreboard Data

Public scoreboard and print links read from `publicTournaments/{tournamentId}`. Logged-in organizer sessions publish this mirror automatically from the private tournament stores.

The public mirror intentionally includes live tournament essentials only: tournament metadata, team names, matches, groups, courts, and announcement text. It does not include Firebase user profiles, player phone numbers, player emails, private player names, or score history.

### Tournament Health

The dashboard includes a Tournament Health panel that checks for broken cross-record references before they become event-day blockers. It currently detects missing teams, detached group matches, invalid court references, stale court locks, double-booked live courts, bracket slots that point to missing records, and completed tournaments with open matches.

Only low-risk repairs are automatic. The current safe repair clears stale court locks without changing match results or incrementing `matchesPlayed`.

## Testing

The test suite covers:

- Tournament format helpers
- Bracket, round-robin, Swiss, double-elimination, and scheduler algorithms
- Score validation
- Zustand stores
- Firebase sanitization
- Role helpers
- Tournament health diagnostics
- Firebase Realtime Database rules
- Key UI flows such as user management, scoring modal, and registration gating

Recommended pre-push check:

```bash
npm run lint && npm run test:run && npm run test:rules && npm run build
```

## CI

GitHub Actions runs on pushes to `main` and pull requests:

- install dependencies with `npm ci`
- dependency audit (non-blocking, high severity and above)
- lint
- unit tests
- Firebase rules tests
- production build + bundle-size budget (`npm run check:bundle`)
- Playwright e2e in Chromium (specs seed local stores and run against the
  dev server with empty Firebase env, so no secrets are needed; traces are
  uploaded on failure)

The workflow lives in `.github/workflows/ci.yml`. Dependabot opens weekly
npm and GitHub Actions update PRs (`.github/dependabot.yml`).

A separate scheduled workflow (`.github/workflows/live-rules.yml`) compares
the deployed Realtime Database rules with `database.rules.json` daily —
deployed-rules drift is a known failure mode ("scores vanishing"), so run
`npm run test:live-rules` manually after any rules deploy until it is
configured. It needs two repository secrets: `FIREBASE_TOKEN` (a Firebase CI
token) and `FIREBASE_DATABASE_INSTANCE` (the RTDB instance name). Until both
are set, the job posts a notice and passes.

## Deployment

The app is designed for static hosting such as Vercel. Build output is generated in `dist`:

```bash
npm run build
```

Make sure the Firebase environment variables are configured in the hosting provider.

## Current Safety Notes

- Public spectator routes are read-only.
- Anonymous users can read only sanitized `publicTournaments/{id}` snapshots; private tournament collections require authentication.
- If a public link shows stale or missing data after a rules/model deploy, open the tournament once as an owner or admin so the app republishes the public snapshot.
- Score entry blocks stale saves if another device changes that match while the modal is open.
- Do not expose unavailable formats until their full user-facing flows are complete and covered by tests.

## Releasing app changes

Bump the version for each app release with `npm version patch --no-git-tag-version` (use `minor` or `major` when appropriate). Add the new version, date, and changes at the top of `CHANGELOG` in `src/version.ts` and `docs/CHANGELOG.md`; keep the in-app list capped at 12 entries so release history does not ride in the bundle. Both club footers read the version from `package.json`.

## Development gotchas

- **Firebase `undefined` kills writes.** `set()`/`update()` reject the entire
  write if any nested value is `undefined`. Always strip `undefined` before
  writing (`stripUndefined()` in `src/hooks/useFirebaseSync.ts`).
- **Firebase turns arrays into objects.** `["a","b"]` becomes
  `{"0":"a","1":"b"}` on round-trip; sanitizers in `useFirebaseSync.ts`
  convert them back on read.
- **Public snapshots publish as deltas.** The first publish per tournament
  in a session writes the whole `publicTournaments/{id}` snapshot; later
  publishes write only changed children (see
  `buildPublicSnapshotDeltaUpdates`). A failed publish resets the baseline,
  so the next attempt republishes the whole snapshot.
- **Error reporting is redacted.** Production errors from the error boundary
  and permanent sync failures are posted to `/api/client-error`, which
  re-redacts server-side and logs one structured line to the Vercel function
  log. Reports carry version/route/record IDs, never contact data or tokens.
- **Light mode only.** Dark mode was intentionally removed; stray `dark:`
  classes are drift, not a feature, and `src/stores/themeStore.ts` is a
  deliberate no-op.
