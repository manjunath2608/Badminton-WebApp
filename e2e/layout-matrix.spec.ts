/**
 * Layout matrix (UI restructure, Package F phase 2).
 *
 * For a single event and for a Tourny-Style parent, in the prep, play and done phases, at five
 * viewports, every signed-in route is visited and checked for: no horizontal page scroll, one page
 * title, no console errors, 44px touch targets and 16px inputs on phones, the phone bottom nav (4 tabs
 * + More, phase aware, never overlapped by the sticky action bar), the page-container width at 1440 and
 * the sidebar from 1024. Deep links and the unknown-route redirects are asserted separately.
 *
 * Local mode (no Firebase config) is always the owner. The other roles are covered by the Vitest layer
 * (src/components/__tests__/RoleMatrix.test.tsx), which mocks auth.
 *
 * Run: `npx playwright test e2e/layout-matrix.spec.ts` (starts the dev server from playwright.config.ts).
 * Narrow it down with `-g "single/play"` or `-g "390x844"`.
 */
import { expect, test, type Page } from '@playwright/test';

const now = '2026-10-17T08:00:00.000Z';

// ---------------------------------------------------------------------------------------------
// Matrix definition
// ---------------------------------------------------------------------------------------------

const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
] as const;

type Kind = 'single' | 'parent';
type Phase = 'prep' | 'play' | 'done';
const KINDS: Kind[] = ['single', 'parent'];
const PHASES: Phase[] = ['prep', 'play', 'done'];

/** Page container width class per tournament route (spec 2c): `data-page-width` and the rendered width at 1440. */
const TOURNAMENT_ROUTES: { path: string; width: 'form' | 'medium' | 'full' }[] = [
  { path: 'dashboard', width: 'full' },
  { path: 'operations', width: 'full' },
  { path: 'registration', width: 'full' },
  { path: 'registration?view=requests', width: 'full' },
  { path: 'registration?view=partners', width: 'full' },
  { path: 'registration?view=teams&filter=unpaid', width: 'full' },
  { path: 'groups', width: 'full' },
  { path: 'knockout', width: 'full' },
  { path: 'courts', width: 'full' },
  { path: 'stats', width: 'full' },
  { path: 'history', width: 'full' },
  { path: 'share', width: 'medium' },
  { path: 'announcements', width: 'form' },
  { path: 'setup', width: 'form' },
  { path: 'setup?section=event', width: 'form' },
  { path: 'setup?section=registration', width: 'form' },
  { path: 'setup?section=format', width: 'form' },
  { path: 'setup?section=operations', width: 'form' },
  { path: 'setup?section=categories', width: 'form' },
  { path: 'setup?section=template', width: 'form' },
];

/** Standalone signed-in routes (no tournament shell). */
const STANDALONE_ROUTES: { path: string; width: 'form' | 'medium' | 'full'; needsAccount?: boolean }[] = [
  { path: '', width: 'full' },
  // Profile and User management need a Firebase user; in local mode (always owner, no account) they render
  // nothing. Only overflow and console errors are asserted for them here; markup is covered by Vitest.
  { path: 'profile', width: 'form', needsAccount: true },
  { path: 'archives', width: 'medium' },
  { path: 'users', width: 'medium', needsAccount: true },
];

/** Desktop content column at 1440: viewport - sidebar (288) - 2 x 32px gutter, capped by Layout's max-w-7xl (1280). */
const FULL_WIDTH_AT_1440 = 1440 - 288 - 64;

/**
 * Touch-target exceptions on phones (< 640). Each entry says why a visible control under 44px is accepted.
 * `match` is tested against `<tag> accessible-name`. Keep this list short; it is reviewed with the spec.
 */
const TOUCH_TARGET_EXCEPTIONS: { match: RegExp; reason: string }[] = [
  {
    match: /^a (skip|powered)/i,
    reason: 'Hidden-until-focus skip links and footer credits are not tap targets.',
  },
];

/** Console messages that are not defects of the app (browser noise in a no-backend dev run). */
const CONSOLE_NOISE: RegExp[] = [
  /favicon/i,
  /Failed to load resource: the server responded with a status of 404/i,
  /apple-touch-icon|manifest/i,
  /\[vite\]/i,
  /Download the React DevTools/i,
];

// ---------------------------------------------------------------------------------------------
// Seeds (localStorage, same shape as e2e/game-day.spec.ts)
// ---------------------------------------------------------------------------------------------

type Rec = Record<string, unknown>;
interface Seed {
  tid: string;
  /** Child tournament id of the first category (parent kind only), for `?cat=`. */
  childId?: string;
  /** Category id of the first category (parent kind only), for `?category=`. */
  categoryId?: string;
  /** In-progress group match id (play phase) for `?match=`. */
  liveMatchId?: string;
  tournaments: Rec;
  pairs: Rec;
  matches: Rec;
  groups: Rec;
  courts: Rec;
  announcements: Rec;
}

function emptyScore() {
  return { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false };
}

function completedScore(pair1Id: string, pair2Id: string, a = 21, b = 14) {
  const winnerId = a > b ? pair1Id : pair2Id;
  return {
    sets: [{ pair1Points: a, pair2Points: b, isComplete: true, winnerId }],
    setsWonByPair1: winnerId === pair1Id ? 1 : 0,
    setsWonByPair2: winnerId === pair2Id ? 1 : 0,
    totalPointsPair1: a,
    totalPointsPair2: b,
    winnerId,
    isComplete: true,
  };
}

const TEAM_NAMES = [
  'Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo',
  'Foxtrot the Unstoppable Smash Brothers of Kista Racket Centre', 'Golf', 'Hotel',
];

function makePairs(tid: string, prefix: string, count: number, opts: { checkedIn?: boolean } = {}): Rec {
  const pairs: Rec = {};
  TEAM_NAMES.slice(0, count).forEach((name, i) => {
    const id = `${prefix}p${i}`;
    const first = name.split(' ')[0];
    pairs[id] = {
      id,
      teamName: name,
      player1: { id: `${id}a`, name: `${first} One`, email: `${first.toLowerCase()}1@example.com`, phone: `+4670123456${i}` },
      player2: { id: `${id}b`, name: `${first} Two` },
      tournamentId: tid,
      isActive: true,
      checkedIn: opts.checkedIn ?? i % 3 === 0,
      createdAt: now,
      seeding: i + 1,
      paymentStatus: i % 4 === 0 ? 'paid' : i % 4 === 1 ? 'paid' : undefined,
      paymentConfirmed: i % 4 === 0 ? true : undefined,
    };
  });
  return pairs;
}

const POOL_SETTINGS = {
  pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', pairsAdvancingPerGroup: 2,
  thirdPlacePlayoff: true, numberOfGroups: 2, knockoutFormat: 'bracket',
};
const FINAL_SETTINGS = { ...POOL_SETTINGS, numberOfGroups: 0, thirdPlacePlayoff: false };

function tournament(id: string, extra: Rec): Rec {
  return {
    id,
    name: 'Autumn Open Doubles 2026',
    date: '2026-10-17',
    startsAt: '2026-10-17T09:00:00',
    endsAt: '2026-10-17T17:00:00',
    venue: 'Kista Racket Center',
    numberOfCourts: 3,
    status: 'registration',
    eventMode: 'shuttle_smashers',
    format: 'pool_to_bracket',
    settings: POOL_SETTINGS,
    registrationDeadlineAt: '2026-10-28T16:00:00.000Z',
    registrationInfo: { entryFeePerTeam: 300 },
    createdAt: now,
    updatedAt: now,
    ...extra,
  };
}

/** Pool play in progress: 2 groups, one live match on Court 1, one finished, the rest queued. The live knockout draw is available. */
function playData(tid: string, prefix: string) {
  const p = (i: number) => `${prefix}p${i}`;
  const groups: Rec = {
    [`${prefix}g1`]: { id: `${prefix}g1`, tournamentId: tid, name: 'A', pairIds: [p(0), p(1), p(2), p(3)], matchIds: [`${prefix}m1`, `${prefix}m2`, `${prefix}m3`], createdAt: now },
    [`${prefix}g2`]: { id: `${prefix}g2`, tournamentId: tid, name: 'B', pairIds: [p(4), p(5), p(6), p(7)], matchIds: [`${prefix}m4`, `${prefix}m5`], createdAt: now },
  };
  const match = (id: string, a: number, b: number, groupId: string, extra: Rec) => ({
    id: `${prefix}${id}`, tournamentId: tid, pair1Id: p(a), pair2Id: p(b), score: emptyScore(),
    status: 'scheduled', stage: 'group', groupId: `${prefix}${groupId}`, createdAt: now, ...extra,
  });
  const matches: Rec = {
    [`${prefix}m1`]: match('m1', 0, 1, 'g1', { status: 'in_progress', courtId: `${prefix}c1` }),
    [`${prefix}m2`]: match('m2', 2, 3, 'g1', {}),
    [`${prefix}m3`]: match('m3', 0, 2, 'g1', {}),
    [`${prefix}m4`]: match('m4', 4, 5, 'g2', { status: 'completed', score: completedScore(p(4), p(5)) }),
    [`${prefix}m5`]: match('m5', 6, 7, 'g2', {}),
  };
  const courts: Rec = {};
  [1, 2, 3].forEach((n) => {
    courts[`${prefix}c${n}`] = {
      id: `${prefix}c${n}`, tournamentId: tid, name: `Court ${n}`, status: n === 1 ? 'in_use' : 'available', matchesPlayed: 0,
      ...(n === 1 ? { currentMatchId: `${prefix}m1` } : {}),
    };
  });
  return { groups, matches, courts };
}

/** A finished single-elimination final: the event is `completed`. */
function doneData(tid: string, prefix: string) {
  const a = `${prefix}p0`;
  const b = `${prefix}p1`;
  const matchId = `${prefix}final`;
  return {
    bracket: {
      id: `${prefix}bracket`, tournamentId: tid, createdAt: now,
      slots: [{ id: `${prefix}slot`, stage: 'final', position: 0, pair1Id: a, pair2Id: b, matchId }],
    },
    matches: {
      [matchId]: {
        id: matchId, tournamentId: tid, pair1Id: a, pair2Id: b, score: completedScore(a, b),
        status: 'completed', stage: 'final', createdAt: now,
      },
    } as Rec,
  };
}

function buildSeed(kind: Kind, phase: Phase): Seed {
  const announcements: Rec = {
    a1: { id: 'a1', tournamentId: kind === 'single' ? 't1' : 'root', message: 'Doors open at 08:30. Warm-up on courts 4 and 5.', authorId: 'owner', authorName: 'Organizer', createdAt: now, isPinned: false },
  };
  if (kind === 'single') {
    const tid = 't1';
    if (phase === 'prep') {
      return { tid, tournaments: { [tid]: tournament(tid, {}) }, pairs: makePairs(tid, '', 8), matches: {}, groups: {}, courts: {}, announcements };
    }
    if (phase === 'play') {
      const d = playData(tid, '');
      return {
        tid, liveMatchId: 'm1',
        tournaments: { [tid]: tournament(tid, { status: 'group_stage' }) },
        pairs: makePairs(tid, '', 8, { checkedIn: true }), matches: d.matches, groups: d.groups, courts: d.courts, announcements,
      };
    }
    const d = doneData(tid, '');
    return {
      tid,
      tournaments: { [tid]: tournament(tid, { status: 'knockout', format: 'single_elimination', settings: FINAL_SETTINGS, numberOfCourts: 2, knockoutBracket: d.bracket }) },
      pairs: makePairs(tid, '', 4, { checkedIn: true }), matches: d.matches, groups: {}, courts: {}, announcements,
    };
  }

  const categories = [
    { id: 'c1', name: "Men's Doubles - Intermediate", isActive: true, skillTier: 'intermediate' },
    { id: 'c2', name: 'Mixed Doubles - Beginner with a very long category name', isActive: true, skillTier: 'beginner_plus' },
  ];
  const root = tournament('root', {
    eventMode: 'tourny_style', tournyStyleEnabled: true, tournyStyleCategories: categories, childTournamentIds: ['k1', 'k2'],
  });
  const child = (id: string, idx: number, extra: Rec) => tournament(id, {
    parentTournamentId: 'root', categoryId: categories[idx].id, categoryLabel: categories[idx].name, ...extra,
  });
  const base = { tid: 'root', childId: 'k1', categoryId: 'c1', announcements };
  if (phase === 'prep') {
    return {
      ...base,
      tournaments: { root, k1: child('k1', 0, {}), k2: child('k2', 1, {}) },
      pairs: { ...makePairs('k1', 'x', 8), ...makePairs('k2', 'y', 3) },
      matches: {}, groups: {}, courts: {},
    };
  }
  if (phase === 'play') {
    const d = playData('k1', 'x');
    return {
      ...base, liveMatchId: 'xm1',
      tournaments: { root, k1: child('k1', 0, { status: 'group_stage' }), k2: child('k2', 1, {}) },
      pairs: { ...makePairs('k1', 'x', 8, { checkedIn: true }), ...makePairs('k2', 'y', 3) },
      matches: d.matches, groups: d.groups, courts: d.courts,
    };
  }
  const d1 = doneData('k1', 'x');
  const d2 = doneData('k2', 'y');
  const done = { status: 'knockout', format: 'single_elimination', settings: FINAL_SETTINGS, numberOfCourts: 2 };
  return {
    ...base,
    tournaments: {
      root,
      k1: child('k1', 0, { ...done, knockoutBracket: d1.bracket }),
      k2: child('k2', 1, { ...done, knockoutBracket: d2.bracket }),
    },
    pairs: { ...makePairs('k1', 'x', 4, { checkedIn: true }), ...makePairs('k2', 'y', 4, { checkedIn: true }) },
    matches: { ...d1.matches, ...d2.matches }, groups: {}, courts: {},
  };
}

async function seedStores(page: Page, seed: Seed) {
  await page.addInitScript((payload) => {
    // Run once per document: keep what the app writes during one test, wipe only on a fresh context.
    if (sessionStorage.getItem('layout-matrix-seeded') === payload.tid) return;
    Object.keys(localStorage)
      .filter((key) => key.startsWith('badminton-'))
      .forEach((key) => localStorage.removeItem(key));
    const wrap = (state: unknown) => JSON.stringify({ state, version: 0 });
    localStorage.setItem('badminton-tournaments', wrap({ tournaments: payload.tournaments, activeTournamentId: payload.tid }));
    localStorage.setItem('badminton-pairs', wrap({ pairs: payload.pairs }));
    localStorage.setItem('badminton-matches', wrap({ matches: payload.matches }));
    localStorage.setItem('badminton-groups', wrap({ groups: payload.groups }));
    localStorage.setItem('badminton-courts', wrap({ courts: payload.courts }));
    localStorage.setItem('badminton-score-history', wrap({ events: {} }));
    localStorage.setItem('badminton-announcements', wrap({ announcements: payload.announcements }));
    sessionStorage.setItem('layout-matrix-seeded', payload.tid);
  }, seed);
}

// ---------------------------------------------------------------------------------------------
// Page helpers
// ---------------------------------------------------------------------------------------------

function trackConsole(page: Page) {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (CONSOLE_NOISE.some((re) => re.test(text))) return;
    errors.push(`console.error: ${text}`);
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  return errors;
}

async function visit(page: Page, hash: string) {
  await page.goto(`/#/${hash}`);
  // Hash-only navigations do not reload: wait for the page title of the new route to render.
  // A page with no title is reported by the one-<h2> assertion, not by a timeout here.
  await page.locator('h2:visible').first().waitFor({ timeout: 4_000 }).catch(() => undefined);
  // Let entrance animations finish: an animating transform makes `position: fixed` bars measure against their parent.
  await page.evaluate(async () => {
    const finite = document.getAnimations().filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.all(finite.map((animation) => animation.finished.catch(() => undefined)));
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

interface TargetReport { tag: string; name: string; height: number; width: number }

/** Visible controls in main / nav / header whose height is below `min`. Inline text links and label-wrapped checkboxes are not controls of their own. */
async function undersizedTargets(page: Page, min: number, scopes: string[] = ['main', 'nav', 'header']): Promise<TargetReport[]> {
  return page.evaluate(({ minHeight, scopeList }) => {
    const isVisible = (el: Element) => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return false;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return false;
      if (el.closest('[hidden], [aria-hidden="true"], .sr-only')) return false;
      return true;
    };
    const nameOf = (el: Element) => (el.getAttribute('aria-label') || el.getAttribute('title') || (el as HTMLElement).innerText || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const selector = scopeList
      .flatMap((scope) => ['button', 'a[href]', 'input', 'select', 'textarea', '[role="button"]', '[role="tab"]'].map((control) => `${scope} ${control}`))
      .join(', ');
    const out: { tag: string; name: string; height: number; width: number }[] = [];
    document.querySelectorAll(selector).forEach((el) => {
      if (!isVisible(el)) return;
      const input = el as HTMLInputElement;
      if (el.tagName === 'INPUT' && ['hidden'].includes(input.type)) return;
      const rect = el.getBoundingClientRect();
      if (rect.height >= minHeight - 0.5) return;
      // A checkbox / radio inside a tall label is one big target.
      if (el.tagName === 'INPUT' && ['checkbox', 'radio'].includes(input.type)) {
        const label = el.closest('label');
        if (label && label.getBoundingClientRect().height >= minHeight - 0.5) return;
      }
      // Inline text link inside running copy.
      if (el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.closest('p, li, dd, span[class*="text-"]')) return;
      out.push({ tag: el.tagName.toLowerCase(), name: nameOf(el), height: Math.round(rect.height * 10) / 10, width: Math.round(rect.width) });
    });
    return out;
  }, { minHeight: min, scopeList: scopes });
}

async function smallInputFonts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    document.querySelectorAll('main input, main select, main textarea, header input, nav input').forEach((el) => {
      const input = el as HTMLInputElement;
      if (['checkbox', 'radio', 'hidden', 'range', 'file', 'color'].includes(input.type)) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0 || el.closest('[hidden]')) return;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 16) out.push(`${el.tagName.toLowerCase()}[${input.type || ''}] "${el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.id || ''}" ${size}px`);
    });
    return out;
  });
}

async function expectedTabs(page: Page) {
  return page.locator('nav [data-nav-tab]').evaluateAll((els) => els.map((el) => el.getAttribute('data-nav-tab')));
}

/** Owner tabs (local mode) per phase; the play seeds have a live knockout draw. */
const OWNER_TABS: Record<Phase, string[]> = {
  prep: ['dashboard', 'registration', 'groups', 'setup', 'more'],
  play: ['dashboard', 'operations', 'groups', 'knockout', 'more'],
  done: ['dashboard', 'stats', 'registration', 'history', 'more'],
};

/** Per-category pages: locked on a category Overview, and a direct URL redirects to Today. */
const OVERVIEW_LOCKED = new Set(['operations', 'groups', 'knockout', 'courts', 'stats', 'history']);

/** A category Overview keeps the same event-level tabs in every phase (its per-category pages are locked). */
const OVERVIEW_TABS = ['dashboard', 'registration', 'announcements', 'setup', 'more'];

// ---------------------------------------------------------------------------------------------
// The matrix
// ---------------------------------------------------------------------------------------------

for (const kind of KINDS) {
  for (const phase of PHASES) {
    for (const viewport of VIEWPORTS) {
      const label = `${kind}/${phase} @ ${viewport.width}x${viewport.height}`;
      test(`layout matrix: ${label}`, async ({ browser }) => {
        test.setTimeout(240_000);
        const seed = buildSeed(kind, phase);
        const phone = viewport.width < 640;
        const context = await browser.newContext({
          viewport,
          deviceScaleFactor: 1,
          isMobile: phone,
          hasTouch: phone,
        });
        const page = await context.newPage();
        const consoleErrors = trackConsole(page);
        await seedStores(page, seed);

        const problems: string[] = [];
        const check = async (route: string, width: 'form' | 'medium' | 'full', hasShell: boolean, needsAccount = false) => {
          await visit(page, route);
          const where = `${route || '/'}`;

          // (a) no horizontal page scroll, measured against the real device width
          const metrics = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            bodyScrollWidth: document.body.scrollWidth,
            innerWidth: window.innerWidth,
            clientWidth: document.documentElement.clientWidth,
          }));
          if (metrics.scrollWidth > metrics.innerWidth || metrics.bodyScrollWidth > metrics.innerWidth) {
            problems.push(`${where}: horizontal page scroll (scrollWidth ${metrics.scrollWidth}, body ${metrics.bodyScrollWidth} > ${metrics.innerWidth})`);
          }
          if (metrics.innerWidth !== viewport.width) problems.push(`${where}: layout viewport ${metrics.innerWidth} != device ${viewport.width}`);

          // (b) exactly one page title
          const titleSelector = route ? 'h2' : 'h1';
          const titles = await page.locator(titleSelector + ':visible').allInnerTexts();
          if (!needsAccount && titles.length !== 1) problems.push(`${where}: expected one <${titleSelector}>, found ${titles.length} (${titles.join(' | ').slice(0, 120)})`);

          // (b2) header rules: max 2 visible actions (+ the overflow menu), max 3 chips, no leftover old-style header
          if (!needsAccount) {
            const header = await page.evaluate(() => {
              const el = document.querySelector('[data-page-header]');
              if (!el) return null;
              const shown = (node: Element) => (node as HTMLElement).getClientRects().length > 0;
              const actions = [...el.querySelectorAll('button, a[href]')]
                .filter((node) => shown(node) && node.getAttribute('aria-label') !== 'More actions' && !node.closest('[role="dialog"]'))
                .map((node) => (node.textContent || node.getAttribute('aria-label') || '').trim());
              return { actions, chips: el.querySelectorAll('span.rounded-full.bg-slate-100').length, hasEyebrow: !!el.querySelector('.tracking-\\[0\\.2em\\], .uppercase') };
            });
            if (header) {
              if (header.actions.length > 2) problems.push(`${where}: header has ${header.actions.length} visible actions (${header.actions.join(', ')})`);
              if (header.chips > 3) problems.push(`${where}: header has ${header.chips} chips`);
              if (header.hasEyebrow) problems.push(`${where}: header still renders an eyebrow`);
            }
          }

          // (c) navigation chrome
          if (hasShell) {
            const bottomNav = page.locator('nav:has([data-nav-tab])');
            const sidebar = page.locator('aside:visible');
            if (viewport.width >= 1024) {
              if (await bottomNav.isVisible()) problems.push(`${where}: bottom nav visible at ${viewport.width}`);
              if ((await sidebar.count()) === 0) problems.push(`${where}: sidebar missing at ${viewport.width}`);
            } else {
              if (!(await bottomNav.isVisible())) problems.push(`${where}: bottom nav missing at ${viewport.width}`);
              const tabs = await expectedTabs(page);
              if (tabs.length !== 5) problems.push(`${where}: bottom nav has ${tabs.length} slots`);
              else if (route.startsWith(`tournament/`)) {
                const spec = kind === 'parent' && route.startsWith(`tournament/${seed.tid}/`) ? OVERVIEW_TABS : OWNER_TABS[phase];
                if (tabs.join() !== spec.join()) problems.push(`${where}: tabs [${tabs.join(', ')}] != spec [${spec.join(', ')}]`);
              }
              const boxes = await page.evaluate(() => {
                const nav = document.querySelector('nav [data-nav-tab]')?.closest('nav')?.getBoundingClientRect();
                const bar = document.querySelector('[data-testid="sticky-action-bar"]')?.getBoundingClientRect();
                const slots = [...document.querySelectorAll('nav [data-nav-tab]')].map((el) => el.getBoundingClientRect().width);
                return { navTop: nav?.top ?? null, barBottom: bar?.bottom ?? null, barTop: bar?.top ?? null, slots };
              });
              if (boxes.barBottom !== null && boxes.navTop !== null && boxes.barBottom > boxes.navTop + 1) {
                problems.push(`${where}: sticky action bar (bottom ${boxes.barBottom}) overlaps bottom nav (top ${boxes.navTop})`);
              }
              const minSlot = viewport.width / 5 - 2;
              if (boxes.slots.some((w) => w < minSlot)) problems.push(`${where}: nav slot narrower than ${Math.round(minSlot)}px (${boxes.slots.map(Math.round).join(',')})`);
            }
          }

          // (d) phone touch targets and input font size
          if (phone && !needsAccount) {
            const small = (await undersizedTargets(page, 44))
              .filter((t) => !TOUCH_TARGET_EXCEPTIONS.some((ex) => ex.match.test(`${t.tag} ${t.name}`)));
            if (small.length) {
              problems.push(`${where}: ${small.length} target(s) < 44px: ${small.slice(0, 6).map((t) => `${t.tag} "${t.name}" ${t.width}x${t.height}`).join('; ')}`);
            }
            const fonts = await smallInputFonts(page);
            if (fonts.length) problems.push(`${where}: inputs under 16px: ${fonts.slice(0, 5).join('; ')}`);
          }

          // (e) container width at 1440
          if (viewport.width === 1440 && !needsAccount) {
            const container = await page.evaluate(() => {
              const el = document.querySelector('[data-page-width]');
              return el ? { width: el.getAttribute('data-page-width'), px: Math.round(el.getBoundingClientRect().width) } : null;
            });
            if (!container) problems.push(`${where}: no PageContainer ([data-page-width]) on the page`);
            else {
              const expectedPx = width === 'form' ? 768 : width === 'medium' ? 896 : null;
              if (container.width !== width) problems.push(`${where}: page-container width "${container.width}" != "${width}"`);
              if (expectedPx !== null && container.px !== expectedPx) problems.push(`${where}: container ${container.px}px != ${expectedPx}px`);
              if (expectedPx === null && hasShell && container.px > FULL_WIDTH_AT_1440 + 1) problems.push(`${where}: full-width container ${container.px}px wider than the content column ${FULL_WIDTH_AT_1440}px`);
            }
          }
        };

        for (const route of TOURNAMENT_ROUTES) {
          if (kind === 'parent' && OVERVIEW_LOCKED.has(route.path)) {
            // The Overview has no groups, matches or courts of its own: these pages redirect to Today.
            await page.goto(`/#/tournament/${seed.tid}/${route.path}`);
            await page.waitForURL(new RegExp(`/tournament/${seed.tid}/dashboard$`), { timeout: 4_000 })
              .catch(() => problems.push(`tournament/${seed.tid}/${route.path}: Overview did not redirect to Today`));
            continue;
          }
          await check(`tournament/${seed.tid}/${route.path}`, route.width, true);
        }
        if (kind === 'parent') {
          // The parent's per-category deep links, and a category child's own pages.
          await check(`tournament/${seed.tid}/registration?cat=${seed.childId}`, 'full', true);
          await check(`tournament/${seed.tid}/registration?category=${seed.categoryId}`, 'full', true);
          await check(`tournament/${seed.childId}/dashboard`, 'full', true);
          await check(`tournament/${seed.childId}/groups`, 'full', true);
        }
        for (const route of STANDALONE_ROUTES) {
          await check(route.path, route.width, false, route.needsAccount);
        }

        // Console output across the whole visit
        problems.push(...consoleErrors);
        await context.close();
        expect(problems, `${label}\n${problems.join('\n')}`).toEqual([]);
      });
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Deep links and redirects
// ---------------------------------------------------------------------------------------------

test.describe('deep links and redirects', () => {
  for (const viewport of [VIEWPORTS[1], VIEWPORTS[4]]) {
    const at = `${viewport.width}x${viewport.height}`;
    const phone = viewport.width < 640;

    async function open(browser: import('@playwright/test').Browser, kind: Kind, phase: Phase) {
      const seed = buildSeed(kind, phase);
      const context = await browser.newContext({ viewport, isMobile: phone, hasTouch: phone });
      const page = await context.newPage();
      const errors = trackConsole(page);
      await seedStores(page, seed);
      return { seed, context, page, errors };
    }

    test(`registration ?view / ?filter select Inbox and Unpaid only @ ${at}`, async ({ browser }) => {
      const { seed, context, page, errors } = await open(browser, 'single', 'prep');
      await visit(page, `tournament/${seed.tid}/registration?view=requests`);
      await expect(page.locator('button[aria-pressed]', { hasText: /^Inbox/ })).toHaveAttribute('aria-pressed', 'true');
      await visit(page, `tournament/${seed.tid}/registration?view=teams&filter=unpaid`);
      await expect(page.locator('button[aria-pressed]', { hasText: /^Teams/ })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('button', { name: /Unpaid only/ })).toHaveAttribute('aria-pressed', 'true');
      expect(errors).toEqual([]);
      await context.close();
    });

    test(`registration ?cat= and ?category= pick the category @ ${at}`, async ({ browser }) => {
      const { seed, context, page, errors } = await open(browser, 'parent', 'prep');
      // ?cat=<child tournament id> (notification bell) and ?category=<category id> (stepper) must both land on category 2.
      for (const query of [`cat=k2`, `category=c2`]) {
        await visit(page, `tournament/${seed.tid}/registration?${query}`);
        await expect(page.getByText('yp0', { exact: false }).first().or(page.getByText('Alpha').first())).toBeVisible();
        const pressed = await page.locator('button[aria-pressed="true"]').allInnerTexts();
        expect(pressed.join(' | '), query).toMatch(/Mixed Doubles/);
        // Category 2 has 3 teams only; the category-1 only team is "Hotel" (8th team).
        await expect(page.getByText('Hotel', { exact: true })).toHaveCount(0);
      }
      for (const query of [`cat=k1`, `category=c1`]) {
        await visit(page, `tournament/${seed.tid}/registration?${query}`);
        const pressed = await page.locator('button[aria-pressed="true"]').allInnerTexts();
        expect(pressed.join(' | '), query).toMatch(/Men's Doubles/);
      }
      expect(errors).toEqual([]);
      await context.close();
    });

    test(`setup ?section=registration opens Registration, others keep their state @ ${at}`, async ({ browser }) => {
      const { seed, context, page, errors } = await open(browser, 'single', 'play');
      // In play phase Registration is closed by default; the deep link must open it and scroll to it.
      await visit(page, `tournament/${seed.tid}/setup`);
      const toggle = page.locator('#registration-settings button[aria-expanded]').first();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await visit(page, `tournament/${seed.tid}/setup?section=registration`);
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByRole('heading', { name: 'Registration window' })).toBeVisible();
      await expect(page.locator('#registration-settings')).toBeInViewport();
      expect(errors).toEqual([]);
      await context.close();
    });

    test(`operations ?action=withdraw opens the walkover sheet @ ${at}`, async ({ browser }) => {
      const { seed, context, page, errors } = await open(browser, 'single', 'play');
      await visit(page, `tournament/${seed.tid}/operations?action=withdraw`);
      await expect(page.getByRole('dialog', { name: /Walkover \/ withdraw/ })).toBeVisible();
      await page.getByRole('button', { name: /Alpha/ }).first().click();
      await expect(page.getByRole('dialog').first()).toBeVisible();
      expect(errors).toEqual([]);
      await context.close();
    });

    test(`groups ?match= opens scoring for the live match and drops the param @ ${at}`, async ({ browser }) => {
      const { seed, context, page, errors } = await open(browser, 'single', 'play');
      await visit(page, `tournament/${seed.tid}/groups?match=${seed.liveMatchId}`);
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect.poll(() => page.evaluate(() => location.hash)).not.toContain('match=');
      expect(errors).toEqual([]);
      await context.close();
    });

    test(`knockout ?match= opens scoring for a live knockout match @ ${at}`, async ({ browser }) => {
      const tid = 't-ko';
      const a = 'p0';
      const b = 'p1';
      const seed: Seed = {
        tid,
        tournaments: {
          [tid]: tournament(tid, {
            status: 'knockout', format: 'single_elimination', settings: FINAL_SETTINGS, numberOfCourts: 2,
            knockoutBracket: { id: 'br', tournamentId: tid, createdAt: now, slots: [{ id: 's1', stage: 'final', position: 0, pair1Id: a, pair2Id: b, matchId: 'mf' }] },
          }),
        },
        pairs: makePairs(tid, '', 2, { checkedIn: true }),
        matches: { mf: { id: 'mf', tournamentId: tid, pair1Id: a, pair2Id: b, score: emptyScore(), status: 'in_progress', stage: 'final', courtId: 'c1', createdAt: now } },
        groups: {},
        courts: { c1: { id: 'c1', tournamentId: tid, name: 'Court 1', status: 'in_use', matchesPlayed: 0, currentMatchId: 'mf' } },
        announcements: {},
      };
      const context = await browser.newContext({ viewport, isMobile: phone, hasTouch: phone });
      const page = await context.newPage();
      const errors = trackConsole(page);
      await seedStores(page, seed);
      await visit(page, `tournament/${tid}/knockout?match=mf`);
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect.poll(() => page.evaluate(() => location.hash)).not.toContain('match=');
      expect(errors).toEqual([]);
      await context.close();
    });

    test(`unknown routes redirect @ ${at}`, async ({ browser }) => {
      const { seed, context, page, errors } = await open(browser, 'single', 'prep');
      await page.goto(`/#/tournament/${seed.tid}/nonsense`);
      await expect.poll(() => page.evaluate(() => location.hash)).toBe(`#/tournament/${seed.tid}/dashboard`);
      await page.goto(`/#/tournament/${seed.tid}`);
      await expect.poll(() => page.evaluate(() => location.hash)).toBe(`#/tournament/${seed.tid}/dashboard`);
      await page.goto('/#/definitely-not-a-page');
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/tournaments');
      await page.goto('/#/leaderboard');
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/tournaments');
      expect(errors).toEqual([]);
      await context.close();
    });
  }
});

// ---------------------------------------------------------------------------------------------
// Sheets and menus on phones: they live outside <main>, so the matrix above does not see them
// ---------------------------------------------------------------------------------------------

test.describe('phone sheets keep 44px targets', () => {
  for (const viewport of [VIEWPORTS[0], VIEWPORTS[1]]) {
    test(`sheets @ ${viewport.width}x${viewport.height}`, async ({ browser }) => {
      test.setTimeout(120_000);
      const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
      const page = await context.newPage();
      const errors = trackConsole(page);
      const problems: string[] = [];
      const sheetScopes = ['[role="dialog"]', '.fixed.inset-0'];
      const scan = async (what: string) => {
        await page.waitForTimeout(400); // the dialog scales in; measure it at rest
        const small = await undersizedTargets(page, 44, sheetScopes);
        const fonts = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] input, [role="dialog"] select, [role="dialog"] textarea')]
          .filter((el) => !['checkbox', 'radio', 'hidden'].includes((el as HTMLInputElement).type) && (el as HTMLElement).offsetParent !== null && parseFloat(getComputedStyle(el).fontSize) < 16)
          .map((el) => (el.getAttribute('aria-label') || el.id || el.tagName).toString()));
        if (small.length) problems.push(`${what}: ${small.slice(0, 6).map((t) => `${t.tag} "${t.name}" ${t.width}x${t.height}`).join('; ')}`);
        if (fonts.length) problems.push(`${what}: inputs under 16px: ${fonts.join(', ')}`);
      };

      // Play phase: More sheet, walkover sheet, scoring dialog
      const play = buildSeed('single', 'play');
      await seedStores(page, play);
      await visit(page, `tournament/${play.tid}/dashboard`);
      await page.getByTitle('More').click();
      await expect(page.getByRole('group', { name: 'Pages' })).toBeVisible();
      await scan('More sheet');
      await page.getByTitle('More').click();
      await visit(page, `tournament/${play.tid}/operations?action=withdraw`);
      await expect(page.getByRole('dialog', { name: /Walkover \/ withdraw/ })).toBeVisible();
      await scan('Walkover sheet');
      await page.getByRole('button', { name: /Alpha/ }).first().click();
      await expect(page.getByRole('dialog').first()).toBeVisible();
      await scan('Withdrawal wizard');
      await visit(page, `tournament/${play.tid}/groups?match=${play.liveMatchId}`);
      await expect(page.getByRole('dialog')).toBeVisible();
      await scan('Scoring dialog');
      await context.close();

      // Prep phase: Teams overflow (Contacts & export), Add Pair form, Share poster QR
      const ctx2 = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
      const page2 = await ctx2.newPage();
      const errors2 = trackConsole(page2);
      const prep = buildSeed('single', 'prep');
      await seedStores(page2, prep);
      await visit(page2, `tournament/${prep.tid}/registration`);
      await page2.getByRole('button', { name: 'More actions' }).first().click();
      await page2.getByRole('button', { name: /Contacts & export/ }).click();
      await expect(page2.getByRole('dialog')).toBeVisible();
      const scan2 = async (what: string) => {
        await page2.waitForTimeout(400);
        const small = await undersizedTargets(page2, 44, sheetScopes);
        if (small.length) problems.push(`${what}: ${small.slice(0, 6).map((t) => `${t.tag} "${t.name}" ${t.width}x${t.height}`).join('; ')}`);
      };
      await scan2('Contacts & export sheet');
      await page2.keyboard.press('Escape');
      await page2.getByRole('button', { name: /Add Pair/ }).first().click();
      await expect(page2.locator('input:visible').first()).toBeVisible();
      await scan2('Add Pair form');
      const fontsAddPair = await smallInputFonts(page2);
      if (fontsAddPair.length) problems.push(`Add Pair form: inputs under 16px: ${fontsAddPair.join('; ')}`);
      await visit(page2, `tournament/${prep.tid}/share`);
      await page2.getByRole('button', { name: /Poster QR/ }).click();
      await expect(page2.getByRole('dialog')).toBeVisible();
      await scan2('Poster QR sheet');
      await ctx2.close();

      problems.push(...errors, ...errors2);
      expect(problems, problems.join('\n')).toEqual([]);
    });
  }
});

// ---------------------------------------------------------------------------------------------
// Game day on a phone: the five tasks within two taps, from Today and from Stats (spec 2d)
// ---------------------------------------------------------------------------------------------

test.describe('game-day tasks within two taps (390x844, play phase)', () => {
  for (const kind of KINDS) {
    for (const start of ['dashboard', 'stats']) {
      test(`${kind}: from ${start}`, async ({ browser }) => {
        test.setTimeout(120_000);
        const seed = buildSeed(kind, 'play');
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const page = await context.newPage();
        const errors = trackConsole(page);
        await seedStores(page, seed);
        const route = kind === 'single' ? seed.tid : seed.childId!;
        const tab = (name: RegExp | string) => page.locator('nav [data-nav-tab]').filter({ hasText: name });
        const home = async () => { await visit(page, `tournament/${route}/${start}`); };

        // 1. Enter / correct a score: Groups tab, then Continue scoring opens the scoring dialog.
        await home();
        await tab('Groups').click();
        await page.getByRole('button', { name: /Continue scoring/ }).first().click();
        await expect(page.getByRole('dialog')).toBeVisible();

        // 2. See live courts and the next matches: one tap on Live.
        await home();
        await tab('Live').click();
        await expect(page.getByRole('heading', { level: 2, name: 'Live' })).toBeVisible();
        await expect(page.getByText('Court 1').first()).toBeVisible();

        // 3. Call / assign a court: Live, then a >= 48px Start here / Start on Court n.
        const start48 = page.getByRole('button', { name: /Start here|Start on Court/ }).first();
        await expect(start48).toBeVisible();
        expect((await start48.boundingBox())!.height).toBeGreaterThanOrEqual(47.5);

        // 4. Walkover / withdrawal: Live, then Walkover / withdraw opens the team picker.
        await page.getByRole('button', { name: /Walkover \/ withdraw/ }).first().click();
        await expect(page.getByRole('dialog', { name: /Walkover \/ withdraw/ })).toBeVisible();

        // 5. Announcements: More → Announcements, composer first and Post is the primary button.
        await home();
        await tab('More').click();
        await page.getByRole('group', { name: 'Pages' }).getByRole('button', { name: 'Announcements' }).click();
        await expect(page.getByRole('heading', { level: 2, name: 'Announcements' })).toBeVisible();
        const post = page.getByRole('button', { name: /^Post/ });
        await expect(post).toBeVisible();
        expect((await post.boundingBox())!.height).toBeGreaterThanOrEqual(47.5);

        expect(errors).toEqual([]);
        await context.close();
      });
    }
  }
});

test('Today (play) is at most two phone screens tall', async ({ browser }) => {
  const seed = buildSeed('single', 'play');
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await seedStores(page, seed);
  await visit(page, `tournament/${seed.tid}/dashboard`);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height).toBeLessThanOrEqual(1700);
  await context.close();
});
