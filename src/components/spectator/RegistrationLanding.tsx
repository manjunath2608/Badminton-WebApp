import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CalendarPlus,
  ClipboardPen,
  ExternalLink,
  Info,
  LayoutGrid,
  Lock,
  MapPin,
  Shuffle,
  Timer,
  Trophy,
  UserPlus,
  UsersRound,
  Wallet,
} from 'lucide-react';
import type { Pair, Tournament } from '../../types';
import type { SyncStatus } from '../../hooks/useFirebaseSync';
import { useTournamentStore } from '../../stores/tournamentStore';
import { usePairStore } from '../../stores/pairStore';
import { useSeekingPartnersStore } from '../../stores/seekingPartnersStore';
import { useNow } from '../../hooks/useNow';
import { useRegistrationWindow } from '../../hooks/useRegistrationWindow';
import { buildEventBriefing, type BriefingCategory } from '../../utils/eventBriefing';
import { BRIEFING_SECTION_IDS } from '../../utils/briefingNav';
import { getOpenRegistrationCategories, getRegistrationCategories } from '../../utils/registrationCategories';
import { formatCountdown } from '../../utils/registrationWindow';
import { formatStartsIn, getEventDateParts, msUntilEventStart } from '../../utils/eventSchedule';
import { buildIcs, downloadIcs, icsFileName, mapsSearchUrl } from '../../utils/calendarInvite';
import { buildPublicLinks, getAppBaseUrl, getPublicRootTournamentId } from '../../utils/shareLinks';
import type { RegistrationLinkState } from '../../utils/registrationNav';
import { RegistrationBanner } from '../RegistrationBanner';
import { SeekingPartnersScoreboardCard } from '../SeekingPartnersScoreboardCard';
import { SpectatorHeader } from './SpectatorHeader';
import { SpectatorSectionNav, type SpectatorNavItem } from './SpectatorSectionNav';
import { ExpandableList, SectionHeading } from './SpectatorUi';
import { sectionId } from './sectionId';
import { APP_VERSION } from '../../version';

export interface RegistrationLandingProps {
  nextMatch?: React.ReactNode;
  tournament: Tournament;
  syncStatus: SyncStatus;
  updatedAt: string;
  onShare: () => void;
  organizerHref?: string;
  onRefresh: () => void;
  refreshing: boolean;
  logoSrc: string;
  clubName: string;
}

const card = 'rounded-xl border border-slate-200 bg-white p-4';
const iconChip = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-700';
const primaryButton = 'inline-flex min-h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-primary-700 px-4 text-base font-semibold text-white transition-colors hover:bg-primary-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2';
const outlineButton = 'inline-flex min-h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-primary-300 bg-white px-4 text-sm font-semibold text-primary-800 transition-colors hover:bg-primary-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2';
const factAction = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 -ml-2 text-sm font-semibold text-primary-800 transition-colors hover:bg-primary-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500';

const STEPS = [
  { icon: ClipboardPen, title: 'Register', text: 'Sign up your team, with or without a partner.' },
  { icon: Shuffle, title: 'Groups are drawn', text: 'Once registration closes, teams are drawn into groups.' },
  { icon: Trophy, title: 'Play on the day', text: 'Matches are called at the venue. Follow live scores here.' },
] as const;

function Fact({ icon: Icon, label, children }: { icon: typeof MapPin; label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-xl border border-primary-100 bg-white p-3.5">
      <span className={iconChip} aria-hidden="true"><Icon size={18} /></span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">{label}</p>
        {children}
      </div>
    </div>
  );
}

/** The "Format" rules section (falls back to the first section) as short, readable blocks. */
function FormatAtAGlance({ sections }: { sections: { heading: string; blocks: Array<{ type: 'p'; text: string } | { type: 'ul'; items: string[] }> }[] }) {
  const format = sections.find((section) => /format/i.test(section.heading)) ?? sections[0];
  if (!format || format.blocks.length === 0) return null;
  return (
    <div data-testid="format-at-a-glance">
      <div className="space-y-1.5 text-sm text-slate-700">
        {format.blocks.map((block, index) => (block.type === 'p'
          ? <p key={index}>{block.text}</p>
          : (
            <ul key={index} className="list-disc space-y-1 pl-5 marker:text-primary-700">
              {block.items.map((item) => <li key={item}>{item}</li>)}
            </ul>
          )))}
      </div>
    </div>
  );
}

/**
 * Spectator page while registration is running (no matches yet): an event landing page with the
 * key facts, how to join, the categories and the registered teams. Only public data is used:
 * team names, category fees and first names of players who asked to be listed.
 */
export function RegistrationLanding({
  tournament, syncStatus, updatedAt, onShare, organizerHref, onRefresh, refreshing, logoSrc, clubName, nextMatch,
}: RegistrationLandingProps) {
  const tournaments = useTournamentStore((s) => s.tournaments);
  const pairsRecord = usePairStore((s) => s.pairs);
  const seekingRecord = useSeekingPartnersStore((s) => s.partners);
  const now = useNow(15_000);
  const windowState = useRegistrationWindow(tournament);

  const rootId = getPublicRootTournamentId(tournaments, tournament.id);
  const joinPath = `/tournament/${rootId}/join`;
  const categories = useMemo(() => getRegistrationCategories(tournament, tournaments), [tournament, tournaments]);
  const openCategories = useMemo(
    () => getOpenRegistrationCategories(tournament, tournaments, now),
    [tournament, tournaments, now]
  );
  const registrationOpen = openCategories.length > 0;

  const teamsByCategory = useMemo(() => {
    const result = new Map<string, Pair[]>();
    categories.forEach((category) => result.set(category.id, []));
    Object.values(pairsRecord).forEach((pair) => {
      if (pair.isActive === false) return;
      result.get(pair.tournamentId)?.push(pair);
    });
    result.forEach((list) => list.sort((a, b) => (a.seeding ?? Number.MAX_SAFE_INTEGER) - (b.seeding ?? Number.MAX_SAFE_INTEGER) || a.teamName.localeCompare(b.teamName)));
    return result;
  }, [categories, pairsRecord]);
  const totalTeams = Array.from(teamsByCategory.values()).reduce((sum, list) => sum + list.length, 0);

  const seekingByCategory = useMemo(() => {
    const result = new Map<string, number>();
    Object.values(seekingRecord).forEach((partner) => result.set(partner.categoryId, (result.get(partner.categoryId) ?? 0) + 1));
    return result;
  }, [seekingRecord]);
  const seekingTotal = openCategories.reduce((sum, category) => sum + (seekingByCategory.get(category.id) ?? 0), 0);

  const briefing = useMemo(() => {
    const counts = Object.fromEntries(categories.map((category) => [category.id, teamsByCategory.get(category.id)?.length ?? 0]));
    return buildEventBriefing(tournament, categories, now, counts);
  }, [tournament, categories, teamsByCategory, now]);
  const briefingById = useMemo(() => new Map<string, BriefingCategory>(briefing.categories.map((category) => [category.id, category])), [briefing]);

  const dateParts = getEventDateParts(tournament);
  const msToStart = msUntilEventStart(tournament, now);
  const hasWindow = !!(windowState?.opensAt || windowState?.deadlineAt);
  const bannerRenders = !!windowState && !(windowState.phase === 'closed' && windowState.closedReason === 'status' && !hasWindow);
  const phase = registrationOpen ? 'open' : windowState?.phase === 'before_open' ? 'before_open' : 'closed';
  const statusChip = phase === 'open'
    ? { label: 'Registration open', className: 'bg-primary-700 text-white' }
    : phase === 'before_open'
      ? { label: 'Registration opens soon', className: 'bg-amber-100 text-amber-950' }
      : { label: 'Registration closed', className: 'bg-slate-700 text-white' };
  const hasCategories = categories.length > 0;
  const feeRange = briefing.categories.length > 0 ? briefing.categories : null;
  const anyFeeOverride = !!feeRange?.some((category) => category.feeIsOverride);

  const handleAddToCalendar = () => {
    const links = buildPublicLinks(rootId, getAppBaseUrl());
    const ics = buildIcs({
      uid: tournament.id,
      title: briefing.title,
      startsAt: tournament.startsAt,
      endsAt: tournament.endsAt,
      date: tournament.date,
      location: briefing.venue || undefined,
      description: [briefing.welcomeText, `Follow the event: ${links.follow}`, `Register: ${links.join}`].filter(Boolean).join('\n'),
      url: links.follow,
    });
    if (ics) downloadIcs(icsFileName(briefing.title), ics);
  };

  // Phone: the bottom CTA bar appears once the hero's own button has scrolled out of view.
  const ctaRef = useRef<HTMLDivElement>(null);
  // Without IntersectionObserver (old browsers, tests) the bar is always shown.
  const [heroCtaVisible, setHeroCtaVisible] = useState(() => typeof IntersectionObserver !== 'undefined');
  useEffect(() => {
    const el = ctaRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => setHeroCtaVisible(entry.isIntersecting));
    observer.observe(el);
    return () => observer.disconnect();
  }, [registrationOpen]);
  const showStickyBar = registrationOpen && hasCategories && !heroCtaVisible;
  const remaining = windowState?.phase === 'open' ? windowState.msUntilClose : null;

  const navItems: SpectatorNavItem[] = [
    { key: 'overview', label: 'Overview', icon: Info },
    ...(hasCategories ? [{ key: 'categories', label: 'Categories', count: categories.length, icon: LayoutGrid }] : []),
    { key: 'teams', label: 'Teams', count: totalTeams, icon: UsersRound },
    ...(registrationOpen ? [{ key: 'partners', label: 'Partners', count: seekingTotal, icon: UserPlus }] : []),
    { key: 'rules', label: 'Rules', icon: BookOpen },
  ];

  const registerState = (categoryId: string): RegistrationLinkState => ({ registerCategoryId: categoryId });
  const soloState: RegistrationLinkState = { registerSolo: true };
  const rulesState: RegistrationLinkState = { scrollTo: BRIEFING_SECTION_IDS.rules };

  return (
    <div className={`sp-tv min-h-screen bg-slate-50 text-slate-900 ${showStickyBar ? 'pb-24 lg:pb-0' : ''}`} data-testid="registration-landing">
      <div id={sectionId('overview')} className="scroll-mt-20">
        <SpectatorHeader
          variant="registration"
          title={briefing.title}
          venue={briefing.venue}
          dateLabel={dateParts.date}
          statusLabel={statusChip.label}
          logoSrc={logoSrc}
          clubName={clubName}
          syncStatus={syncStatus}
          updatedAt={updatedAt}
          onShare={onShare}
          organizerHref={organizerHref}
          alertsOpen={false}
          onToggleAlerts={() => undefined}
          onRefresh={onRefresh}
          refreshing={refreshing}
        >
          <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start 2xl:grid-cols-[minmax(0,1fr)_26rem]">
            <div className="contents lg:block lg:min-w-0">
              <div className="order-1 flex flex-wrap items-center gap-1.5">
                <span data-testid="registration-status-chip" className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${statusChip.className}`}>
                  {phase === 'closed' ? <Lock size={13} aria-hidden="true" /> : <span className="h-2 w-2 rounded-full bg-current" aria-hidden="true" />}
                  {statusChip.label}
                </span>
                {hasCategories && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-100 bg-white px-3 py-1 text-xs font-medium text-slate-700">
                    <LayoutGrid size={13} aria-hidden="true" className="text-primary-700" />
                    {categories.length} {categories.length === 1 ? 'category' : 'categories'}
                  </span>
                )}
                {totalTeams > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-100 bg-white px-3 py-1 text-xs font-medium tabular-nums text-slate-700">
                    <UsersRound size={13} aria-hidden="true" className="text-primary-700" />
                    {totalTeams} {totalTeams === 1 ? 'team' : 'teams'} registered
                  </span>
                )}
              </div>
              {briefing.welcomeText && <p className="order-2 max-w-prose text-sm text-slate-700 lg:mt-3">{briefing.welcomeText}</p>}

              <div className="order-4 grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] lg:mt-4" data-testid="event-key-facts">
                <Fact icon={CalendarDays} label="Date & time">
                  <p className="text-base font-semibold text-slate-950">{dateParts.date || 'To be announced'}</p>
                  {dateParts.time && <p className="text-sm tabular-nums text-slate-700">{dateParts.time} <span className="text-slate-600">(Stockholm)</span></p>}
                  <button type="button" onClick={handleAddToCalendar} className={`${factAction} mt-1`}>
                    <CalendarPlus size={15} aria-hidden="true" />
                    Add to calendar
                  </button>
                </Fact>
                {briefing.venue && (
                  <Fact icon={MapPin} label="Venue">
                    <p className="line-clamp-2 text-base font-semibold text-slate-950">{briefing.venue}</p>
                    <p className="text-sm text-slate-700">{tournament.numberOfCourts} courts</p>
                    <a href={mapsSearchUrl(briefing.venue)} target="_blank" rel="noopener noreferrer" className={`${factAction} mt-1`}>
                      <ExternalLink size={15} aria-hidden="true" />
                      Open in maps
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </Fact>
                )}
                {msToStart !== null && (
                  <Fact icon={Timer} label="Starts in">
                    <p data-testid="starts-in" className="text-2xl font-bold tabular-nums leading-tight text-primary-800">{formatStartsIn(msToStart)}</p>
                    <p className="text-sm text-slate-700">{msToStart > 0 ? 'until the first match' : 'Follow live scores here'}</p>
                  </Fact>
                )}
              </div>
              <div className="order-5">{nextMatch}</div>
            </div>

            <section ref={ctaRef} aria-label="Registration" className="order-3 rounded-xl border border-primary-200 bg-white p-4" data-testid="registration-card">
              {bannerRenders ? (
                <RegistrationBanner tournament={tournament} variant="compact" openHeading="Registration is open" />
              ) : (
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700">
                  <Lock size={14} aria-hidden="true" />
                  <h2 className="text-sm font-semibold">Registration closed</h2>
                </div>
              )}
              {registrationOpen && hasCategories ? (
                <div className="mt-3 space-y-2">
                  <Link to={joinPath} className={primaryButton}>
                    Register your team <ArrowRight size={17} aria-hidden="true" />
                  </Link>
                  <Link to={joinPath} state={soloState} className={outlineButton}>
                    <UserPlus size={16} aria-hidden="true" /> Register without a partner
                  </Link>
                  <p className="pt-1 text-center text-xs text-slate-600">
                    {briefing.price.defaultPerTeamLabel} per team{briefing.price.defaultPerTeam > 0 ? ` (${briefing.price.defaultPerPersonLabel} per person)` : ''}
                    {anyFeeOverride ? ', varies by category' : ''}
                  </p>
                </div>
              ) : phase === 'closed' ? (
                <div className="mt-3 flex items-start gap-3 rounded-lg bg-slate-50 p-3" data-testid="groups-placeholder">
                  <span className={iconChip} aria-hidden="true"><Shuffle size={18} /></span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Groups will be drawn soon</p>
                    <p className="mt-0.5 text-sm text-slate-700">Registration is closed. The registered teams are listed below; the draw and match schedule follow shortly.</p>
                  </div>
                </div>
              ) : null}
            </section>
          </div>
        </SpectatorHeader>
      </div>

      <SpectatorSectionNav items={navItems} />

      <main className="mx-auto max-w-7xl px-3 py-5 pb-10 sm:px-4 sm:py-6 2xl:max-w-[96rem]">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start 2xl:grid-cols-[minmax(0,1fr)_26rem]">
          <div className="contents lg:block lg:min-w-0 lg:space-y-5">
            {hasCategories && (
              <section id={sectionId('categories')} className={`${card} order-1 scroll-mt-20`} aria-label="Categories">
                <SectionHeading title="Categories" icon={LayoutGrid} count={categories.length} />
                <div className="grid gap-3 sm:grid-cols-2" data-testid="category-cards">
                  {categories.map((category) => {
                    const info = briefingById.get(category.id);
                    const teams = teamsByCategory.get(category.id)?.length ?? 0;
                    const seeking = seekingByCategory.get(category.id) ?? 0;
                    const open = info?.open ?? false;
                    return (
                      <article key={category.id} data-testid="category-card" className="flex flex-col rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-base font-semibold text-slate-950">{info?.label ?? category.name}</h3>
                          {!open && <span className="shrink-0 rounded-full bg-slate-200 px-2 py-px text-xs font-semibold text-slate-700">Closed</span>}
                        </div>
                        <p className="mt-1 text-sm font-semibold tabular-nums text-primary-800">
                          {info?.feePerTeamLabel}
                          <span className="font-normal text-slate-700">{info && info.feePerTeam > 0 ? ` per team · ${info.feePerPersonLabel} per person` : ''}</span>
                        </p>
                        <ul className="mt-2 flex flex-wrap gap-1.5">
                          <li className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-xs font-medium tabular-nums text-slate-700 ring-1 ring-slate-200">
                            <UsersRound size={12} aria-hidden="true" className="text-primary-700" />
                            {teams} {teams === 1 ? 'team' : 'teams'} registered
                          </li>
                          {open && seeking > 0 && (
                            <li className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-xs font-medium tabular-nums text-slate-700 ring-1 ring-slate-200">
                              <UserPlus size={12} aria-hidden="true" className="text-primary-700" />
                              {seeking} looking for a partner
                            </li>
                          )}
                        </ul>
                        {open && (
                          <Link
                            to={joinPath}
                            state={registerState(category.id)}
                            aria-label={`Register in ${info?.label ?? category.name}`}
                            className={`${outlineButton} mt-3`}
                          >
                            Register <ArrowRight size={15} aria-hidden="true" />
                          </Link>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            <section id={sectionId('teams')} className={`${card} order-2 scroll-mt-20`} aria-label="Registered teams">
              <SectionHeading title="Registered teams" icon={UsersRound} count={totalTeams} />
              {totalTeams === 0 ? (
                <div className="flex flex-col items-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center" data-testid="teams-empty">
                  <span className={iconChip} aria-hidden="true"><UsersRound size={18} /></span>
                  <p className="mt-3 text-base font-semibold text-slate-900">{registrationOpen ? 'Be the first to register' : 'No teams registered'}</p>
                  <p className="mt-1 max-w-sm text-sm text-slate-700">
                    {registrationOpen ? 'No team has signed up yet. Teams appear here as soon as they register.' : 'Registration ended without any teams.'}
                  </p>
                  {registrationOpen && hasCategories && (
                    <Link to={joinPath} className={`${primaryButton} mt-4 sm:w-auto sm:min-w-56`}>
                      Register your team <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {categories.map((category) => {
                    const list = teamsByCategory.get(category.id) ?? [];
                    return (
                      <div key={category.id} data-testid="teams-category">
                        <div className="mb-2 flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900">{briefingById.get(category.id)?.label ?? category.name}</h3>
                          <span className="rounded-full bg-slate-200 px-2 py-px text-xs font-semibold tabular-nums text-slate-700">{list.length}</span>
                        </div>
                        {list.length === 0 ? (
                          <p className="rounded-lg border border-dashed border-slate-300 px-3 py-2.5 text-sm text-slate-700">No teams in this category yet.</p>
                        ) : (
                          <ExpandableList
                            items={list}
                            preview={12}
                            className="grid gap-1.5 sm:grid-cols-2 2xl:grid-cols-3"
                            render={(pair) => (
                              <div key={pair.id} className="flex min-w-0 items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary-50 text-xs font-bold tabular-nums text-primary-800" aria-hidden="true">
                                  {list.indexOf(pair) + 1}
                                </span>
                                <span className="min-w-0 truncate text-sm font-medium text-slate-900" title={pair.teamName}>{pair.teamName}</span>
                              </div>
                            )}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section id={sectionId('how')} className={`${card} order-4 scroll-mt-20`} aria-label="How it works">
              <SectionHeading title="How it works" icon={ClipboardPen} />
              <ol className="grid gap-4 sm:grid-cols-3" data-testid="how-it-works">
                {STEPS.map((step, index) => (
                  <li key={step.title} className="flex items-start gap-3 rounded-lg bg-slate-50 p-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-700 text-sm font-bold tabular-nums text-white" aria-hidden="true">{index + 1}</span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{step.title}</p>
                      <p className="mt-0.5 text-sm text-slate-700">{step.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </div>

          <div className="contents lg:block lg:min-w-0 lg:space-y-5">
            <div className="order-3 empty:hidden">
              <SeekingPartnersScoreboardCard tournament={tournament} panel />
            </div>

            <section id={sectionId('rules')} className={`${card} order-5 scroll-mt-20`} aria-label="Format and rules">
              <SectionHeading title="Format at a glance" icon={BookOpen} />
              <FormatAtAGlance sections={briefing.rules.sections} />
              {hasCategories && (
                <Link to={joinPath} state={rulesState} className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-lg text-sm font-semibold text-primary-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500">
                  Read the full rules <ArrowRight size={15} aria-hidden="true" />
                </Link>
              )}
            </section>

            <section id={sectionId('payment')} className={`${card} order-6 scroll-mt-20`} aria-label="Entry fee and payment">
              <SectionHeading title="Entry fee & payment" icon={Wallet} />
              <div className="flex items-baseline gap-2">
                <p className="text-2xl font-bold tabular-nums text-slate-950">{briefing.price.defaultPerTeamLabel}</p>
                <p className="text-sm text-slate-700">per team{briefing.price.defaultPerTeam > 0 ? ` · ${briefing.price.defaultPerPersonLabel} per person` : ''}</p>
              </div>
              {anyFeeOverride && <p className="mt-1 text-xs text-slate-600">The fee differs for some categories, see each category above.</p>}
              {(briefing.price.howToPay || briefing.price.paymentFallback) && (
                <div className="mt-3 rounded-lg bg-primary-50 p-3">
                  <h3 className="text-sm font-semibold text-primary-950">How to pay</h3>
                  <p className="mt-1 text-sm text-slate-800">{briefing.price.howToPay ?? briefing.price.paymentFallback}</p>
                </div>
              )}
            </section>
          </div>
        </div>

        <footer className="mt-10 border-t border-slate-200 pt-4 text-center text-xs text-slate-600">
          <p>Designed &amp; developed by <span className="font-semibold text-slate-800">Manjunath K</span></p>
          <p className="mt-1">Shuttle Smashers Tournament v{APP_VERSION}</p>
        </footer>
      </main>

      {showStickyBar && (
        <div
          data-testid="sticky-register-bar"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white px-3 pt-2.5 lg:hidden"
          style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}
        >
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <div className="min-w-0 flex-1 text-xs leading-tight text-slate-700">
              <p className="font-semibold text-slate-900">Registration open</p>
              {remaining !== null && <p className="tabular-nums">Closes in {formatCountdown(remaining)}</p>}
            </div>
            <Link to={joinPath} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-primary-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-primary-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2">
              Register your team <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
