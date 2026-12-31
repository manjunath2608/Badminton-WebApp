import type { RulesSection, Tournament } from '../types';
import { isCategoryOpenForRegistration, tournamentCategoryLabel } from './registrationCategories';
import { REGISTRATION_TIME_ZONE, parseVenueInstant } from './registrationWindow';

/**
 * Pure builder for the public "event briefing" (welcome, categories, price, rules).
 * Everything is derived from real tournament data plus the organizer's optional
 * `registrationInfo`. Reusable by any page; it never touches stores or the clock.
 */

export const DEFAULT_ENTRY_FEE_PER_TEAM = 300;
export const FEE_CURRENCY = 'SEK';
export const PAYMENT_FALLBACK_TEXT = 'Payment details will be shared after registration';

/** Used when the organizer has not written their own payment instructions. */
export const DEFAULT_HOW_TO_PAY = 'Pay by Swish to Nadia: +46 70 771 46 92. Please write your names in the Swish message.';

const p = (text: string) => ({ type: 'p' as const, text });
const ul = (...items: string[]) => ({ type: 'ul' as const, items });

/** Organizer-written rules shown on every registration page until the organizer customises them. */
export const DEFAULT_RULES_SECTIONS: readonly RulesSection[] = [
  {
    heading: 'Format',
    blocks: [
      p('Events: Men\u2019s Doubles and Mixed Doubles, same rules for both.'),
      p('Group Stage'),
      ul(
        'Teams are drawn into groups once registration closes. Group size depends on entries.',
        'Round robin: every team plays every other team in its group once.',
        'Top 2 advance to the Top Tier Knockout.',
        'The 3rd-placed team in each group goes to the Bottom Tier Knockout.',
      ),
      p('Top Tier Knockout: Single elimination. Lose once and you\u2019re out.'),
      p('Bottom Tier Knockout: Single elimination. The winner takes 3rd place. \u{1F949}'),
    ],
  },
  {
    heading: 'Scoring',
    blocks: [
      p('Group Stage: Best of 3 games to 15 points, rally point, no deuce: the first team to 15 wins the game.'),
      p('Knockouts (both tiers): Best of 3 games to 21 points, rally point, no deuce: the first team to 21 wins the game.'),
    ],
  },
  {
    heading: 'Equipment and Court Rules',
    blocks: [
      ul(
        '\u{1F3F8} Shuttles: Games are played with Yonex Mavis 350, provided by the organizer.',
        'Ready to play: Be at the courts when your match is called. Late teams may forfeit (walkover) at the organizer\u2019s discretion.',
        'Court calls: Matches are called over the court announcements.',
        'Results: Scores are confirmed to one of the admins after each match.',
      ),
    ],
  },
];

export const DEFAULT_RULES_SUMMARY = 'Format, scoring and court rules';

/** Validates stored rules (public data of unknown shape). Returns null when absent or malformed. */
export function sanitizeRulesSections(value: unknown): RulesSection[] | null {
  if (!Array.isArray(value)) return null;
  const out: RulesSection[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const { heading, blocks } = raw as { heading?: unknown; blocks?: unknown };
    const clean: RulesSection['blocks'] = [];
    if (Array.isArray(blocks)) {
      for (const b of blocks) {
        if (!b || typeof b !== 'object') continue;
        const block = b as { type?: unknown; text?: unknown; items?: unknown };
        if (block.type === 'p' && typeof block.text === 'string' && block.text.trim()) clean.push({ type: 'p', text: block.text.trim() });
        else if (block.type === 'ul') {
          const items = cleanBullets(block.items);
          if (items.length > 0) clean.push({ type: 'ul', items });
        }
      }
    }
    const h = typeof heading === 'string' ? heading.trim() : '';
    if (h || clean.length > 0) out.push({ heading: h, blocks: clean });
  }
  return out;
}

/**
 * Markdown-lite for the organizer editor: "# " starts a section heading, "* " (or "- ") a bullet,
 * any other non-empty line is a paragraph. Blank lines are ignored.
 */
export function parseRulesText(text: string): RulesSection[] {
  const sections: RulesSection[] = [];
  let current: RulesSection | null = null;
  const ensure = () => (current ??= (sections.push({ heading: '', blocks: [] }), sections[sections.length - 1]));
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^#\s+/.test(line)) {
      current = { heading: line.replace(/^#\s+/, '').trim(), blocks: [] };
      sections.push(current);
    } else if (/^[*\-\u2022]\s+/.test(line)) {
      const sec = ensure();
      const item = line.replace(/^[*\-\u2022]\s+/, '').trim();
      const last = sec.blocks[sec.blocks.length - 1];
      if (last?.type === 'ul') last.items.push(item);
      else sec.blocks.push({ type: 'ul', items: [item] });
    } else {
      ensure().blocks.push({ type: 'p', text: line });
    }
  }
  return sections;
}

export function rulesToText(sections: readonly RulesSection[]): string {
  return sections
    .map((s) => [
      ...(s.heading ? [`# ${s.heading}`] : []),
      ...s.blocks.flatMap((b) => (b.type === 'p' ? [b.text] : b.items.map((i) => `* ${i}`))),
    ].join('\n'))
    .join('\n\n');
}

function rulesSummary(sections: readonly RulesSection[]): string {
  const heads = sections.map((s) => s.heading).filter(Boolean);
  return heads.length > 0 ? heads.join(', ') : 'Rules';
}

export interface BriefingCategory {
  id: string;
  label: string;
  open: boolean;
  feePerTeam: number;
  feePerPerson: number;
  feePerTeamLabel: string;
  feePerPersonLabel: string;
  /** True when the organizer set a fee for this category that differs from the default. */
  feeIsOverride: boolean;
  /** Registered team count only (safe to expose publicly). */
  teamCount: number;
}

export interface EventBriefing {
  title: string;
  welcomeText: string;
  venue: string;
  dateLabel: string;
  categories: BriefingCategory[];
  price: {
    defaultPerTeam: number;
    defaultPerPerson: number;
    defaultPerTeamLabel: string;
    defaultPerPersonLabel: string;
    /** Organizer text, or null when none was entered. */
    howToPay: string | null;
    /** Shown only when howToPay is null. */
    paymentFallback: string | null;
  };
  /** Organizer-written Format & rules text (the default text unless customised). */
  rules: { sections: RulesSection[]; summary: string; isDefault: boolean };
  /** Organizer's own extra notes only; empty unless customised. */
  extraRules: string[];
}

// ── Price formatting ────────────────────────────────────────────────

const sekFormatter = new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 2 });

export function sanitizeFee(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

export function formatSek(amount: number): string {
  return `${sekFormatter.format(amount)} ${FEE_CURRENCY}`;
}

export function feePerPerson(feePerTeam: number): number {
  return feePerTeam / 2;
}

export function resolveCategoryFee(root: Tournament, categoryId: string): { fee: number; isOverride: boolean } {
  const info = root.registrationInfo;
  const base = sanitizeFee(info?.entryFeePerTeam, DEFAULT_ENTRY_FEE_PER_TEAM);
  const raw = info?.categoryFees?.[categoryId];
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return { fee: raw, isOverride: raw !== base };
  }
  return { fee: base, isOverride: false };
}

// ── Dates (Europe/Stockholm, 24h) ───────────────────────────────────

function dayFormatter(timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}
const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: REGISTRATION_TIME_ZONE, hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
});

export function formatEventDates(tournament: Pick<Tournament, 'date' | 'startsAt' | 'endsAt'>): string {
  const start = parseVenueInstant(tournament.startsAt);
  if (start !== null) {
    const stockholmDay = dayFormatter(REGISTRATION_TIME_ZONE);
    const startDay = stockholmDay.format(new Date(start));
    const startTime = timeFormatter.format(new Date(start));
    const end = parseVenueInstant(tournament.endsAt);
    if (end === null || end <= start) return `${startDay}, ${startTime} (Stockholm time)`;
    const endDay = stockholmDay.format(new Date(end));
    const endTime = timeFormatter.format(new Date(end));
    return endDay === startDay
      ? `${startDay}, ${startTime}–${endTime} (Stockholm time)`
      : `${startDay}, ${startTime} – ${endDay}, ${endTime} (Stockholm time)`;
  }
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(tournament.date || '');
  if (dateOnly) {
    const ms = Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 12);
    return dayFormatter('UTC').format(new Date(ms));
  }
  return tournament.date || '';
}

// ── Builder ─────────────────────────────────────────────────────────

function cleanBullets(list: unknown): string[] {
  return Array.isArray(list)
    ? list.filter((v): v is string => typeof v === 'string').map((v) => v.trim()).filter(Boolean)
    : [];
}

/**
 * @param tournament the event (root) tournament, carrying `registrationInfo`
 * @param categories the category tournaments (or [tournament] for a plain event)
 * @param now epoch ms, injected for testability (decides which categories are open)
 * @param teamCounts registered team count per category id (counts only, no personal data)
 */
export function buildEventBriefing(
  tournament: Tournament,
  categories: Tournament[],
  now: number,
  teamCounts: Record<string, number> = {}
): EventBriefing {
  const info = tournament.registrationInfo;
  const known: Record<string, Tournament> = { [tournament.id]: tournament };
  categories.forEach((c) => { known[c.id] = c; });

  const defaultFee = sanitizeFee(info?.entryFeePerTeam, DEFAULT_ENTRY_FEE_PER_TEAM);
  const sources = categories.length > 0 ? categories : [tournament];

  const briefingCategories: BriefingCategory[] = sources.map((category) => {
    const { fee, isOverride } = resolveCategoryFee(tournament, category.id);
    return {
      id: category.id,
      label: tournamentCategoryLabel(category),
      open: isCategoryOpenForRegistration(category, known, now),
      feePerTeam: fee,
      feePerPerson: feePerPerson(fee),
      feePerTeamLabel: fee === 0 ? 'Free' : formatSek(fee),
      feePerPersonLabel: fee === 0 ? 'Free' : formatSek(feePerPerson(fee)),
      feeIsOverride: isOverride,
      teamCount: Math.max(0, teamCounts[category.id] ?? 0),
    };
  });

  const customRules = sanitizeRulesSections(info?.rulesSections);
  const rules = customRules
    ? { sections: customRules, summary: rulesSummary(customRules), isDefault: false }
    : { sections: DEFAULT_RULES_SECTIONS.map((sec) => ({ ...sec })), summary: DEFAULT_RULES_SUMMARY, isDefault: true };
  // Only the organizer's own extra notes are shown; the old generic defaults duplicated the rules text.
  const extraRules = cleanBullets(info?.extraRules);

  const howToPay = info?.howToPay?.trim() || DEFAULT_HOW_TO_PAY;

  return {
    title: info?.title?.trim() || tournament.name,
    welcomeText: info?.welcomeText?.trim() || '',
    venue: info?.venueOverride?.trim() || tournament.venue || '',
    dateLabel: info?.dateText?.trim() || formatEventDates(tournament),
    categories: briefingCategories,
    price: {
      defaultPerTeam: defaultFee,
      defaultPerPerson: feePerPerson(defaultFee),
      defaultPerTeamLabel: defaultFee === 0 ? 'Free' : formatSek(defaultFee),
      defaultPerPersonLabel: defaultFee === 0 ? 'Free' : formatSek(feePerPerson(defaultFee)),
      howToPay,
      paymentFallback: howToPay ? null : PAYMENT_FALLBACK_TEXT,
    },
    rules,
    extraRules,
  };
}
