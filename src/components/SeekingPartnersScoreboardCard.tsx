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
}

/**
 * Compact public "Looking for a partner" list for the spectator scoreboard. It only reads the
 * already-sanitised public list (id, category, first name, note) and links to the registration
 * page, where the existing team-up form lives. Renders nothing when the list is empty or
 * registration is closed for every listed category.
 */
export function SeekingPartnersScoreboardCard({ tournament }: SeekingPartnersScoreboardCardProps) {
  const tournaments = useTournamentStore((s) => s.tournaments);
  const partnersRecord = useSeekingPartnersStore((s) => s.partners);
  const [expanded, setExpanded] = useState(false);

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
  if (total === 0) return null;

  const joinPath = `/tournament/${tournament.parentTournamentId || tournament.id}/join`;
  const linkState: SeekingPartnersLinkState = { scrollTo: SEEKING_PARTNERS_SECTION_ID };
  const collapsible = total > SCOREBOARD_COLLAPSED_COUNT;
  const hiddenOnMobile = (index: number) => collapsible && !expanded && index >= SCOREBOARD_COLLAPSED_COUNT;

  return (
    <section
      aria-labelledby="scoreboard-seeking-partners-title"
      data-testid="scoreboard-seeking-partners"
      className="mt-4 rounded-lg border border-slate-200 bg-white p-3 sm:mt-6 sm:p-4 2xl:hidden"
    >
      <div className="flex items-center gap-2">
        <UserPlus size={16} className="shrink-0 text-primary-700" aria-hidden="true" />
        <h2 id="scoreboard-seeking-partners-title" className="text-sm font-black text-slate-950 sm:text-base">Looking for a partner</h2>
        <span className="rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-bold text-primary-800">{total}</span>
      </div>
      <div className="mt-3 space-y-3">
        {groups.map((group) => (
          <div key={group.categoryId} className={hiddenOnMobile(group.start) ? 'hidden sm:block' : undefined}>
            <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{group.label}</h3>
            <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {group.list.map((partner, i) => (
                <li
                  key={partner.id}
                  className={`items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 ${
                    hiddenOnMobile(group.start + i) ? 'hidden sm:flex' : 'flex'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-950">{partner.firstName}</p>
                    {partner.note && <p className="truncate text-xs text-slate-600">{partner.note}</p>}
                  </div>
                  <Link
                    to={joinPath}
                    state={linkState}
                    aria-label={`Team up with ${partner.firstName} (${group.label})`}
                    className="shrink-0 rounded-lg border border-primary-200 bg-primary-50 px-3 py-1.5 text-xs font-semibold text-primary-800 transition-colors hover:bg-primary-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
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
          className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-primary-800 hover:bg-primary-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:hidden"
        >
          {expanded ? <>Show fewer <ChevronUp size={14} aria-hidden="true" /></> : <>Show all {total} <ChevronDown size={14} aria-hidden="true" /></>}
        </button>
      )}
    </section>
  );
}
