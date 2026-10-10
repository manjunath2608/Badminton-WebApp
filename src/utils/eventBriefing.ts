import type { Tournament, TournamentFormat, TournamentSettings } from '../types';
import { isCategoryOpenForRegistration, tournamentCategoryLabel } from './registrationCategories';
import { getPlateLabel, isPlateEnabled } from './plateBracket';
import { REGISTRATION_TIME_ZONE, parseInstant } from './registrationWindow';
import { isKillGameSet, isSetComplete, normalizeScoringSettings } from './scoring/badmintonRules';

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
export const PLATE_DEFAULT_LABEL = 'Plate';

/** Generic, non-binding defaults. Shown clearly marked as defaults until the organizer edits them. */
export const DEFAULT_EXTRA_RULES: readonly string[] = [
  'Be at the venue and ready to play when your match is called. Teams that are late may forfeit the match (walkover) at the organizer\'s discretion.',
  'Bring your own racket. Shuttles are provided by the organizer.',
  'Matches are called by court announcements, so stay close to the courts.',
  'Results are confirmed at the scoring table after each match.',
];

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

export interface BriefingRuleSet {
  /** Category labels this rule set covers, or null when it applies to every category. */
  appliesTo: string[] | null;
  formatLabel: string;
  /** Short sentences, in reading order. */
  format: string[];
  scoring: string[];
  standings: string[];
  /** Present only when the plate bracket is enabled for a pool-to-knockout format. */
  plate: { label: string; text: string } | null;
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
  ruleSets: BriefingRuleSet[];
  extraRules: { bullets: string[]; isDefault: boolean };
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
  const start = parseInstant(tournament.startsAt);
  if (start !== null) {
    const stockholmDay = dayFormatter(REGISTRATION_TIME_ZONE);
    const startDay = stockholmDay.format(new Date(start));
    const startTime = timeFormatter.format(new Date(start));
    const end = parseInstant(tournament.endsAt);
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

// ── Rules ───────────────────────────────────────────────────────────

export interface PlateConfig {
  enabled: boolean;
  label: string;
  /** Highest in-group rank that plays the plate (undefined = every non-qualifier). */
  maxRank?: number;
  /** True when this tournament sets plateEnabled itself (true or false), so it overrides the event default. */
  explicit: boolean;
}

/** Reads the real engine settings (`settings.knockoutSettings`); enabled follows isPlateEnabled (format-aware). */
export function getPlateConfig(tournament: Tournament): PlateConfig {
  const ks = tournament.settings?.knockoutSettings;
  return {
    enabled: isPlateEnabled(tournament),
    label: getPlateLabel(tournament),
    ...(ks?.plateMaxRank && ks.plateMaxRank > 0 ? { maxRank: Math.floor(ks.plateMaxRank) } : {}),
    explicit: typeof ks?.plateEnabled === 'boolean',
  };
}

function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] || 'th'}`;
}

function plateParagraph(cfg: PlateConfig, advancing: number, wildcards: number): string {
  const { label, maxRank } = cfg;
  const miss = wildcards > 0 ? ' (and miss a wildcard place)' : '';
  if (maxRank && maxRank > advancing) {
    const range = maxRank === advancing + 1
      ? ordinal(maxRank)
      : `${ordinal(advancing + 1)}\u2013${ordinal(maxRank)}`;
    return `${label} bracket: teams finishing ${range} in their group${miss} play the ${label}, a separate knockout bracket. Its winner is crowned ${label} champion, with recognition at third-place level. Teams finishing lower are eliminated after the groups.`;
  }
  const outside = advancing === 1 ? 'Teams that do not win their group' : `Teams that finish outside the top ${advancing} of their group`;
  return `${label} bracket: ${outside}${miss} are not eliminated. They continue in a separate ${label} knockout bracket, and its winner is crowned ${label} champion, with recognition at third-place level.`;
}

function describeScoring(raw: TournamentSettings, prefix: string): string[] {
  const s = normalizeScoringSettings(raw);
  const target = s.pointsPerSet;
  const sets = Math.max(1, s.numberOfSets || 1);
  const out: string[] = [];

  if (sets === 1) out.push(`${prefix}A match is a single game to ${target} points.`);
  else if (sets === 2 && s.allowMatchDraws) out.push(`${prefix}A match is two games to ${target} points. One game each ends the match as a draw.`);
  else out.push(`${prefix}Matches are best of ${sets} games to ${target} points. Rally scoring: a point is scored on every rally.`);

  if (s.deuceRule === 'standard') {
    let cap = target;
    for (let p = target; p <= target + 40; p++) {
      if (isSetComplete({ pair1Points: p, pair2Points: p - 1, isComplete: false }, s, 0)) { cap = p; break; }
    }
    out.push(`Deuce: at ${target - 1}-${target - 1} a game continues until one side leads by 2 points, up to a maximum of ${cap} points.`);
  } else {
    out.push(`No deuce: the first side to ${target} points wins the game.`);
  }

  if (sets >= 3 && isKillGameSet(2, s)) {
    out.push(`If games are level at one each, a deciding kill game is played to ${s.killGamePoints} points (no deuce).`);
  }
  return out;
}

function groupsSentence(settings: TournamentSettings): string {
  const n = settings.numberOfGroups;
  return n && n > 0
    ? `Teams are split into ${n} group${n === 1 ? '' : 's'}.`
    : 'Teams are drawn into groups once registration closes. The number of groups depends on how many teams register.';
}

const GROUP_STANDINGS = [
  'Group standings are decided by: 1) most wins, 2) head-to-head result among the tied teams, 3) set difference, 4) point difference.',
];

function buildRuleSet(t: Tournament, root: Tournament): Omit<BriefingRuleSet, 'appliesTo'> {
  const settings = t.settings;
  const format: TournamentFormat = t.format || 'pool_to_bracket';
  const usesRoundRobinKnockout = settings.knockoutFormat === 'round_robin_points';
  const advancing = Math.max(1, settings.pairsAdvancingPerGroup || 1);
  const wild = settings.wildcardAdvancers || 0;
  // Plate settings live on the category when it sets them (explicitly on OR off), otherwise on the event.
  const own = getPlateConfig(t);
  const plateCfg = own.explicit ? own : getPlateConfig(root);

  const formatLines: string[] = [];
  let standings: string[] = [];
  let formatLabel: string;
  let plate: BriefingRuleSet['plate'] = null;

  if (format === 'single_elimination') {
    formatLabel = 'Single elimination';
    formatLines.push('Straight knockout bracket: lose once and you are out.');
    if (settings.thirdPlacePlayoff) formatLines.push('A third-place playoff is played between the two semi-final losers.');
  } else if (format === 'round_robin') {
    formatLabel = 'Round robin';
    formatLines.push(groupsSentence(settings));
    formatLines.push('Every team plays every other team in its group once. There is no knockout stage; final placing is decided by the group standings.');
    standings = GROUP_STANDINGS;
  } else if (format === 'pool_to_bracket' || format === 'pool_to_round_robin_playoff') {
    formatLabel = 'Groups, then knockout';
    formatLines.push(groupsSentence(settings));
    formatLines.push('Every team plays every other team in its group once.');
    const who = advancing === 1 ? 'The winner' : `The top ${advancing} teams`;
    formatLines.push(
      `${who} of each group advance${advancing === 1 ? 's' : ''} to the knockout stage${wild > 0 ? `, plus the ${wild} best of the remaining teams (wildcards)` : ''}.`
    );
    if (usesRoundRobinKnockout || format === 'pool_to_round_robin_playoff') {
      formatLines.push('The knockout stage is a round robin among the qualified teams. Final placing is decided by total points scored, then point difference, then wins.');
    } else {
      formatLines.push('The knockout stage is a single-elimination bracket: lose once and you are out.');
      if (settings.thirdPlacePlayoff) formatLines.push('A third-place playoff is played between the two semi-final losers.');
    }
    standings = GROUP_STANDINGS;
    if (plateCfg.enabled) {
      plate = { label: plateCfg.label, text: plateParagraph(plateCfg, advancing, wild) };
    }
  } else {
    const spaced = String(format).replace(/_/g, ' ');
    formatLabel = spaced.charAt(0).toUpperCase() + spaced.slice(1);
    formatLines.push('The organizer will explain the format at the venue.');
  }

  const scoring = describeScoring(settings, '');
  const ko = settings.knockoutSettings;
  if (ko && (format === 'pool_to_bracket' || format === 'pool_to_round_robin_playoff')) {
    const koSettings: TournamentSettings = { ...settings, ...ko };
    const group = JSON.stringify(describeScoring(settings, ''));
    const knock = describeScoring(koSettings, 'Knockout stage: ');
    if (JSON.stringify(describeScoring(koSettings, '')) !== group) scoring.push(...knock);
  }

  return { formatLabel, format: formatLines, scoring, standings, plate };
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

  // Group identical rule sets so a single-format event shows one block.
  const groups = new Map<string, { labels: string[]; ruleSet: Omit<BriefingRuleSet, 'appliesTo'> }>();
  sources.forEach((category) => {
    const ruleSet = buildRuleSet(category, tournament);
    const key = JSON.stringify(ruleSet);
    const entry = groups.get(key);
    if (entry) entry.labels.push(tournamentCategoryLabel(category));
    else groups.set(key, { labels: [tournamentCategoryLabel(category)], ruleSet });
  });
  const ruleSets: BriefingRuleSet[] = Array.from(groups.values()).map(({ labels, ruleSet }) => ({
    ...ruleSet,
    appliesTo: groups.size === 1 ? null : labels,
  }));

  const custom = info?.extraRules;
  const extraRules = Array.isArray(custom)
    ? { bullets: cleanBullets(custom), isDefault: false }
    : { bullets: [...DEFAULT_EXTRA_RULES], isDefault: true };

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
    ruleSets,
    extraRules,
  };
}
