import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronUp, UserPlus } from 'lucide-react';
import type { Tournament } from '../types';
import type { PublicSeekingPartner } from '../types/registrationRequest';
import { useSeekingPartnersStore } from '../stores/seekingPartnersStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { getOpenRegistrationCategories, tournamentCategoryLabel } from '../utils/registrationCategories';
import { SEEKING_PARTNERS_SECTION_ID } from './SeekingPartnersPublic';

/** Entries shown on small screens before "Show all N" is needed. */
export const SCOREBOARD_COLLAPSED_COUNT = 5;

/** Router state read by the registration page to scroll to the existing "looking for a partner" section. */
export interface SeekingPartnersLinkState { scrollTo: typeof SEEKING_PARTNERS_SECTION_ID }

interface SeekingPartnersScoreboardCardProps {
  /** The tournament shown on the scoreboard (an event or one of its categories). */
  tournament: Tournament;
  /** Start with the list folded to a single header row (spectator page). */
  defaultCollapsed?: boolean;
  /**
   * Full-width card for the registration landing: always visible (no 2xl hiding), a roomier layout,
   * and a one-line prompt instead of nothing while the list is empty and registration is open.
   */
  panel?: boolean;
}

/**
 * Compact public "Looking for a partner" list for the spectator scoreboard. It only reads the
 * already-sanitised public list (id, category, first name, note) and links to the registration
 * page, where the existing team-up form lives. Renders nothing when the list is empty or
 * registration is closed for every listed category.
 */
export function SeekingPartnersScoreboardCard({ tournament, defaultCollapsed = false, panel = false }: SeekingPartnersScoreboardCardProps) {
  const tournaments = useTournamentStore((s) => s.tournaments);
  const partnersRecord = useSeekingPartnersStore((s) => s.partners);
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState(!defaultCollapsed);

  // Re-evaluate when a registration window opens or closes while the scoreboard stays open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  const groups = useMemo(() => {
    const open = getOpenRegistrationCategories(tournament, tournaments, now);
    const labels = new Map(open.map((category) => [category.id, tournamentCategoryLabel(category)]));
    const byCategory = new Map<string, PublicSeekingPartner[]>();
    Object.values(partnersRecord).forEach((partner) => {
      if (!labels.has(partner.categoryId)) return;
      byCategory.set(partner.categoryId, [...(byCategory.get(partner.categoryId) || []), partner]);
    });
    return Array.from(byCategory.entries())
      .map(([categoryId, list]) => ({
        categoryId,
        label: labels.get(categoryId) || 'Category',
        list: [...list].sort((a, b) => a.firstName.localeCompare(b.firstName) || a.id.localeCompare(b.id)),
      }))
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((group, index, all) => ({
        ...group,
        // Position of the group's first entry in the flat, sorted list (drives the mobile collapse).
        start: all.slice(0, index).reduce((sum, previous) => previous.list.length + sum, 0),
      }));
  }, [tournament, tournaments, partnersRecord, now]);

  const total = groups.reduce((sum, group) => sum + group.list.length, 0);
  const anyOpen = useMemo(
    () => panel && getOpenRegistrationCategories(tournament, tournaments, now).length > 0,
    [panel, tournament, tournaments, now]
  );
  const joinPath = `/tournament/${tournament.parentTournamentId || tournament.id}/join`;
  if (total === 0) {
    if (!panel || !anyOpen) return null;
    return (
      <section
        id="sp-partners"
        aria-labelledby="scoreboard-seeking-partners-title"
        data-testid="scoreboard-seeking-partners-empty"
        className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-4"
      >
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-700" aria-hidden="true"><UserPlus size={15} /></span>
          <h2 id="scoreboard-seeking-partners-title" className="text-base font-semibold text-slate-900 sm:text-lg">Looking for a partner</h2>
        </div>
        <p className="mt-2 text-sm text-slate-700">No one is looking for a partner right now. Registering solo? We will list your first name so others can team up with you.</p>
        <Link
          to={joinPath}
          state={{ registerSolo: true }}
          className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-primary-200 bg-primary-50 px-3 text-sm font-semibold text-primary-800 transition-colors hover:bg-primary-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
        >
          Register without a partner
        </Link>
      </section>
    );
  }

  const linkState: SeekingPartnersLinkState = { scrollTo: SEEKING_PARTNERS_SECTION_ID };
  const collapsible = total > SCOREBOARD_COLLAPSED_COUNT;
  const hiddenOnMobile = (index: number) => collapsible && !expanded && index >= SCOREBOARD_COLLAPSED_COUNT;

  return (
    <section
      id={panel ? 'sp-partners' : undefined}
      aria-labelledby="scoreboard-seeking-partners-title"
      data-testid="scoreboard-seeking-partners"
      className={panel
        ? 'scroll-mt-20 rounded-xl border border-slate-200 bg-white px-4 py-3'
        : 'rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900 2xl:hidden'}
    >
      <div className="flex items-center gap-2">
        <h2 id="scoreboard-seeking-partners-title" className={`min-w-0 flex-1 font-semibold text-slate-900 dark:text-slate-100 ${panel ? 'text-base sm:text-lg' : 'text-sm'}`}>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
            className="flex min-h-9 w-full items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            <UserPlus size={15} className="shrink-0 text-primary-700 dark:text-primary-300" aria-hidden="true" />
            <span className="truncate">Looking for a partner</span>
          </button>
        </h2>
        <span className="rounded-full bg-primary-50 px-2 py-px text-xs font-semibold tabular-nums text-primary-800 dark:bg-primary-900/30 dark:text-primary-200">{total}</span>
        {open ? <ChevronUp size={16} className="text-slate-500" aria-hidden="true" /> : <ChevronDown size={16} className="text-slate-500" aria-hidden="true" />}
      </div>
      {open && (
      <>
      <div className="mt-2 space-y-2.5">
        {groups.map((group) => (
          <div key={group.categoryId} className={hiddenOnMobile(group.start) ? 'hidden sm:block' : undefined}>
            <h3 className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-400">{group.label}</h3>
            <ul className={panel ? 'grid gap-1.5' : 'grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3'}>
              {group.list.map((partner, i) => (
                <li
                  key={partner.id}
                  className={`items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950 ${
                    hiddenOnMobile(group.start + i) ? 'hidden sm:flex' : 'flex'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-950 dark:text-slate-100">{partner.firstName}</p>
                    {partner.note && <p className="truncate text-xs text-slate-600 dark:text-slate-400">{partner.note}</p>}
                  </div>
                  <Link
                    to={joinPath}
                    state={linkState}
                    aria-label={`Team up with ${partner.firstName} (${group.label})`}
                    className="shrink-0 rounded-lg border border-primary-200 bg-primary-50 px-2.5 py-1 text-xs font-semibold text-primary-800 transition-colors hover:bg-primary-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
                  >
                    Team up
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {collapsible && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-primary-800 hover:bg-primary-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:hidden"
        >
          {expanded ? <>Show fewer <ChevronUp size={14} aria-hidden="true" /></> : <>Show all {total} <ChevronDown size={14} aria-hidden="true" /></>}
        </button>
      )}
      </>
      )}
    </section>
  );
}
