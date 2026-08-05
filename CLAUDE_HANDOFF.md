# Claude handoff note — read once, then delete

This file is **not project documentation** — it's a one-time briefing for a fresh
Claude Code instance on a new machine, written by a previous session on
2026-07-20 right after shipping v2.0.0. The user (Manjunath) is switching
laptops and asked for this so context isn't lost.

**Your job, in order:**
1. Read this whole file.
2. Spot-check the claims below against the current code/`git log` — this is a
   point-in-time snapshot, not live state, and may already be stale.
3. Check your memory directory (`~/.claude/projects/.../memory/MEMORY.md` for
   this project path) — if it already has these facts (e.g. the user's home
   directory itself was migrated), don't duplicate.
4. Otherwise, save the durable facts below into your own memory system as
   proper memory files (with frontmatter, indexed in `MEMORY.md`), same as
   you'd do organically.
5. Delete this file (`git rm CLAUDE_HANDOFF.md`) and commit that deletion.
6. Only then continue with whatever the user asks next.

---

## What this project is

Badminton club tournament manager. React 19 + TypeScript + Vite 7 + Tailwind
CSS 4.1, Zustand (persist middleware → localStorage) for state, Firebase
Realtime Database (europe-west1) for multi-device sync, HashRouter (Vercel
deployment). PWA via vite-plugin-pwa.

## Hard-won gotchas (verify against current code before trusting)

- **Firebase `undefined` kills writes.** `set()`/`update()` reject the ENTIRE
  write if any nested value is `undefined`, and the failure is swallowed by
  `.catch()` — looks like it succeeded, data is just gone. Always strip
  `undefined` before writing (`stripUndefined()` in
  [src/hooks/useFirebaseSync.ts](src/hooks/useFirebaseSync.ts)).
- **Firebase turns arrays into objects.** `["a","b"]` → `{"0":"a","1":"b"}` on
  round-trip. Convert back with `ensureArray()` on read.
- **This repo lives inside OneDrive** (`~/Library/CloudStorage/OneDrive-VoyadoAB/VS Code/badminton-tournament`).
  OneDrive's file-sync throttles Vite/Vitest's heavy small-file I/O: dev
  server boot can take 20s+, and `vitest run` (parallel workers) can produce
  spurious "Timeout waiting for worker to respond" errors that skip whole
  test files. Fix: run tests with `--no-file-parallelism`, or don't trust a
  parallel run's failures without re-checking sequentially. If it gets bad,
  suggest moving the working copy outside OneDrive (git remote is the real
  backup anyway).
- **Terminal `git push` works fine** — remote uses SSH alias
  `github.com-personal`. (An older memory claiming push needed the VS Code
  GUI was wrong/stale — corrected 2026-07-20.)
- **Dark mode was intentionally removed in v7.5.2** but the codebase still had
  stray `dark:` Tailwind classes and two resurrected no-op toggle components
  as untracked files as of 2026-07-20 (deleted in v2.0.0). If you see `dark:`
  classes or a theme toggle again, it's probably drift, not a real feature —
  check `src/stores/themeStore.ts` (a deliberate no-op) before assuming dark
  mode is supposed to work.

## What happened in the v2.0.0 session (2026-07-20)

Full audit + fix pass, run mostly via parallel background agents (each scoped
to a disjoint file list to avoid conflicts), then committed as `75c14a6` /
tag `v2.0.0`. Two parts:

**Design overhaul** — replaced glassmorphism/rainbow-gradient UI with a solid
card system, one brand color (teal, `primary-600`, no more
teal→blue→orange gradients), self-hosted **Archivo Variable** font (was:
Inter declared but never actually loaded), app background reduced to a quiet
flat tone (photo now login-page-only), all emoji in UI copy replaced with
lucide icons/plain text, tournament cards restructured for a11y (nested
interactive elements), ~2MB dead image assets deleted, organizer avatar
compressed 776KB→87KB. See [src/styles/globals.css](src/styles/globals.css)
for the central surface/color system — most pages inherit it via shared
components (`Button`, `Card`, `Input`, `Select`, `Badge`) rather than
per-page overrides.

**Correctness fixes** (originally 16 verified findings from a prior audit
turn in the same conversation; findings 1–16 minus a false positive — see
below):
- Duplicating a tournament now also copies its courts (`duplicateTournamentCascade`
  in [src/utils/tournamentActions.ts](src/utils/tournamentActions.ts)) —
  previously copies had zero courts until settings were re-saved.
- Forfeits/walkovers now score using the tournament's actual points-per-set
  and set count instead of hardcoded 21-0 × 2 sets
  (`getForfeitScoring` in [src/utils/scoring/forfeitScoring.ts](src/utils/scoring/forfeitScoring.ts)).
  **Caveat: matches forfeited before this fix still have the old fabricated
  scores in Firebase — no migration was run.**
- Group standings apply a head-to-head tiebreaker for two-way ties before
  falling back to set/point difference
  ([src/utils/algorithms/standingsCalculator.ts](src/utils/algorithms/standingsCalculator.ts)).
- Wildcard qualification compares teams by per-match ratios, not raw totals,
  so groups of different sizes are compared fairly
  ([src/utils/qualification.ts](src/utils/qualification.ts)).
- Brackets with 17+ qualifiers previously collided two different rounds under
  the same `round_of_16` stage key, corrupting winner routing. Added
  `round_of_32`/`round_of_64` stages
  ([src/utils/algorithms/bracketGenerator.ts](src/utils/algorithms/bracketGenerator.ts),
  [src/types/match.ts](src/types/match.ts)) and updated every consumer that
  orders/labels stages (`matchScheduler.ts`, `useMatchNotifications.ts`,
  `formatters.ts`, `KnockoutPage.tsx`, `PrintBracketPage.tsx`).
- Bye matches are flagged `isBye` and excluded from player stats
  ([src/pages/StatsPage.tsx](src/pages/StatsPage.tsx)).
- Double-elimination's losers bracket no longer stalls forever when a bye
  seat should cascade (format is still **not exposed in the UI** —
  `FORMAT_META['double_elimination'].available === false` in
  [src/types/tournament.ts](src/types/tournament.ts) — this fix just makes it
  ship-ready for whenever it is exposed).
- Kill-game (2-games-plus-tiebreaker) scoring normalization was duplicated
  per-page; centralized into `normalizeScoringSettings()` in
  [src/utils/scoring/badmintonRules.ts](src/utils/scoring/badmintonRules.ts).
- Public registration now blocks a second submission from the same
  player/email for the same tournament (client-side check).
- Sync hardening in `useFirebaseSync.ts`: the remote-echo suppression flag is
  now cleared synchronously (was a 50ms `setTimeout` that could swallow an
  unrelated local write); pending debounced writes now flush on
  `pagehide`/tab-hide and persist to `localStorage` (`badminton-pending-sync-writes`)
  so a failed/offline write survives a reload and retries.
- **False positive, no fix needed:** scorekeeper score writes being rejected
  by Firebase security rules — the child-level rules
  (`matches/$mid`, `courts/$cid`, `scoreHistory/$eid`) already grant
  scorekeeper access, which is how the app actually writes. Added a rules
  test proving the exact batched-write shape works. **Still worth a live
  check**: run `npm run test:live-rules` to confirm the *deployed* rules
  match the repo — if a real organizer ever reports scores vanishing, that's
  the first thing to check.

Version numbering: bumped `10.1.3` → `2.0.0` at the user's explicit request
(they wanted this release called "V2.0"). This is a numeric downgrade but
purely cosmetic — nothing in the app does version comparison logic. The
in-app changelog (`CHANGELOG` in [src/version.ts](src/version.ts)) explains
the restart inline.

## Where to look for more

- `git log` on `main` — commit `75c14a6` has the full structured commit
  message for this release.
- [src/version.ts](src/version.ts) — human-readable changelog, same info in
  more casual language.
- `git tag` — `v2.0.0` marks this release.
