/**
 * Mobile layout regression contracts (v2.11.1 bugs, guarded from v2.11.2).
 *
 * Manjunath's phone screenshot showed: brand logo hidden on mobile, the
 * Upcoming/Past toggle overlapping repeat/New session, a duplicate
 * "Upcoming" filter button, and a cramped tab bar. The audit also found the
 * Tournaments heading overflowing at 360px and a double border on the Stats
 * search. These tests resolve the effective CSS declarations at phone widths
 * (media queries + source order, exact-selector cascade) so reverting any of
 * those fixes fails the fast unit suite — no browser needed. Real rendered
 * overflow/overlap at 360/390/430px is covered by e2e/mobile-weekly.spec.ts.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// ?raw CSS imports are empty under Vitest, so read the sources from disk.
const weeklyCss = readFileSync(join(process.cwd(), 'src/weekly/weekly.css'), 'utf8');
const tournamentCss = readFileSync(
  join(process.cwd(), 'src/styles/tournament-home.css'),
  'utf8',
);

interface Rule {
  selectors: string[];
  declarations: Map<string, string>;
  maxWidth: number | null;
  minWidth: number | null;
  order: number;
}

function parseRules(css: string): Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Rule[] = [];
  let order = 0;

  const walk = (chunk: string, maxWidth: number | null, minWidth: number | null) => {
    let i = 0;
    while (i < chunk.length) {
      const open = chunk.indexOf('{', i);
      if (open === -1) return;
      const prelude = chunk.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < chunk.length && depth > 0) {
        if (chunk[j] === '{') depth += 1;
        else if (chunk[j] === '}') depth -= 1;
        j += 1;
      }
      const body = chunk.slice(open + 1, j - 1);
      if (prelude.startsWith('@media')) {
        const max = /max-width:\s*(\d+)px/.exec(prelude);
        const min = /min-width:\s*(\d+)px/.exec(prelude);
        walk(
          body,
          max ? Number(max[1]) : maxWidth,
          min ? Number(min[1]) : minWidth,
        );
      } else if (prelude && !prelude.startsWith('@')) {
        const declarations = new Map<string, string>();
        for (const part of body.split(';')) {
          const colon = part.indexOf(':');
          if (colon === -1) continue;
          declarations.set(
            part.slice(0, colon).trim(),
            part.slice(colon + 1).trim().replace(/\s+/g, ' '),
          );
        }
        rules.push({
          selectors: prelude.split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
          declarations,
          maxWidth,
          minWidth,
          order: order++,
        });
      }
      i = j;
    }
  };

  walk(text, null, null);
  return rules;
}

const weekly = parseRules(weeklyCss);
const tournament = parseRules(tournamentCss);

/** Effective value of `property` for an exact selector at a viewport width. */
function effective(rules: Rule[], selector: string, property: string, width: number) {
  let value: string | undefined;
  for (const rule of rules) {
    if (!rule.selectors.includes(selector)) continue;
    if (rule.maxWidth !== null && width > rule.maxWidth) continue;
    if (rule.minWidth !== null && width < rule.minWidth) continue;
    const declared = rule.declarations.get(property);
    if (declared !== undefined) value = declared;
  }
  return value;
}

const PHONE_WIDTHS = [360, 390, 430];

describe('brand logo stays visible on mobile', () => {
  it.each(PHONE_WIDTHS)('owner weekly header shows compact logo at %ipx', (width) => {
    expect(effective(weekly, '.wk-owner .wk-brand', 'display', width)).toBe('flex');
    expect(effective(weekly, '.wk-owner .wk-brand img', 'width', width)).toBe('34px');
    // Only the wordmark text is hidden to save space, never the logo itself.
    expect(effective(weekly, '.wk-owner .wk-brand > span', 'display', width)).toBe('none');
  });

  it.each(PHONE_WIDTHS)('tournament app bar shows compact logo at %ipx', (width) => {
    const brand = '.event-appbar:has(.workspace-nav) > button';
    expect(effective(tournament, brand, 'display', width)).toBe('flex');
    expect(effective(tournament, `${brand} > span`, 'display', width)).toBe('none');
  });

  it.each(PHONE_WIDTHS)('public brand truncates instead of crowding actions at %ipx', (width) => {
    expect(effective(weekly, '.wk-public .wk-brand', 'min-width', width)).toBe('0');
    expect(effective(weekly, '.wk-public .wk-brand > span', 'text-overflow', width)).toBe('ellipsis');
    expect(effective(weekly, '.wk-public .wk-brand', 'display', width)).not.toBe('none');
  });
});

describe('schedule toolbar cannot collide on mobile', () => {
  it.each(PHONE_WIDTHS)('toggle owns a full-width grid row at %ipx', (width) => {
    expect(effective(weekly, '.wk-schedule-toolbar', 'grid-template-areas', width))
      .toBe('"range range" "filter action" "month month"');
    expect(effective(weekly, '.wk-range-toggle', 'grid-area', width)).toBe('range');
    expect(effective(weekly, '.wk-range-toggle', 'width', width)).toBe('100%');
    // Venue dropdown inline in the filter area; month inline below in Past.
    expect(effective(weekly, '.wk-inline-venue', 'grid-area', width)).toBe('filter');
    expect(effective(weekly, '.wk-inline-month', 'grid-area', width)).toBe('month');
    expect(effective(weekly, '.wk-schedule-actions', 'grid-area', width)).toBe('action');
    // Compactness: the filter wrapper must not shrink-wrap the toggle inside
    // a flex box (huge empty space right of the toggle, wasted rows below).
    expect(effective(weekly, '.wk-schedule-filter-control', 'display', width)).toBe('contents');
    expect(effective(weekly, '.wk-range-toggle', 'justify-self', width)).toBe('stretch');
    expect(effective(weekly, '.wk-range-toggle', 'box-sizing', width)).toBe('border-box');
  });

  it.each(PHONE_WIDTHS)('range buttons share the row with 44px targets at %ipx', (width) => {
    expect(effective(weekly, '.wk-range-toggle button', 'flex', width)).toBe('1');
    expect(effective(weekly, '.wk-range-toggle button', 'min-height', width)).toBe('44px');
  });
});

describe('weekly tab bar fits phones', () => {
  it.each(PHONE_WIDTHS)('icons hidden, labels keep 44px targets at %ipx', (width) => {
    expect(effective(weekly, '.wk-nav button svg', 'display', width)).toBe('none');
    expect(effective(weekly, '.wk-nav button', 'min-height', width)).toBe('44px');
    expect(effective(weekly, '.wk-nav button', 'white-space', width)).toBe('nowrap');
  });

  it('icons return above the phone breakpoint', () => {
    expect(effective(weekly, '.wk-nav button svg', 'display', 600)).not.toBe('none');
  });
});

describe('audit overflow fixes stay in place', () => {
  it.each(PHONE_WIDTHS)('tournaments heading wraps at %ipx', (width) => {
    expect(effective(tournament, '.event-heading', 'flex-wrap', width)).toBe('wrap');
    expect(effective(tournament, '.event-heading > div:first-child', 'min-width', width)).toBe('0');
    expect(effective(tournament, '.event-heading > .flex', 'flex-wrap', width)).toBe('wrap');
  });

  it('stats search has a single border (input itself is borderless)', () => {
    expect(effective(weekly, '.wk-find-me input', 'border', 390)).toBe('0');
    expect(effective(weekly, '.wk-find-me input', 'box-shadow', 390)).toBe('none');
    expect(effective(weekly, '.wk-find-me label', 'max-width', 390)).toBe('100%');
    expect(effective(weekly, '.wk-find-me input', 'min-width', 390)).toBe('0');
  });
});

describe('archived section stays removed (v2.12.1)', () => {
  it('no archived-link row styles remain to waste toolbar space', () => {
    expect(weeklyCss).not.toContain('.wk-archived-link');
  });
});
