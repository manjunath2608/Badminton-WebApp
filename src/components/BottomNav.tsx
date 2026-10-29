import { useNavigate, useLocation, useParams } from 'react-router-dom';
import { MoreHorizontal, Share2, Monitor, Link as LinkIcon, ClipboardCheck, Printer } from 'lucide-react';
import { useState } from 'react';
import { usePermissions } from '../hooks/usePermissions';
import { useShareLinks } from '../hooks/useShareLinks';
import { useTournamentNavContext } from '../navigation/phase';
import { NAV, currentPathOf, getMobileTabs, type NavCaps, type RouteKey } from '../navigation/routes';

const MORE_ROW_BASE = 'flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';
const MORE_ICON_BOX = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500';
const MORE_GROUP_LABEL = 'px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500';

const BOTTOM_ITEM_BASE = 'flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400';
const BOTTOM_ICON_BASE = 'flex h-8 w-11 items-center justify-center rounded-lg transition-all';
const BOTTOM_ICON_ACTIVE = 'bg-primary-50 shadow-sm ring-1 ring-primary-100';

export function BottomNav() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [showMore, setShowMore] = useState(false);
  const { canEditSettings, canShareTournament, canManageTeams, canPostAnnouncements, canEditScores } = usePermissions();
  const { tournament, phase, isCategoryOverview, lockReason } = useTournamentNavContext(id);
  const { links, copySpectatorLink, copyRegistrationLink, share } = useShareLinks(id);

  if (!id) return null;

  const basePath = `/tournament/${id}`;
  const currentPath = currentPathOf(location.pathname, id);
  const caps: NavCaps = { canEditSettings, canShareTournament, canManageTeams, canPostAnnouncements, canEditScores };
  const { tabs, more } = getMobileTabs({
    phase: phase ?? 'prep',
    caps,
    format: tournament?.format,
    isLocked: (key) => !!lockReason(key),
    overview: isCategoryOverview,
  });
  const onTab = tabs.some((key) => NAV[key].path === currentPath);
  const moreActive = showMore || !onTab;

  const go = (key: RouteKey) => {
    // Settings live on the event (its category editor), never on a category.
    const target = key === 'setup' && tournament?.parentTournamentId ? `/tournament/${tournament.parentTournamentId}` : basePath;
    navigate(`${target}${NAV[key].path}`);
    setShowMore(false);
  };

  return (
    <>
      {/* More menu overlay */}
      {showMore && (
        <div className="fixed inset-0 z-40 bg-slate-950/10 backdrop-blur-[1px] lg:hidden" onClick={() => setShowMore(false)}>
          <div
            className="absolute inset-x-3 rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xl shadow-slate-950/15 animate-fadeIn sm:left-auto sm:w-72"
            style={{
              bottom: 'calc(4.75rem + env(safe-area-inset-bottom, 0px))',
              maxHeight: 'calc(100dvh - 4.75rem - env(safe-area-inset-bottom, 0px) - 4.5rem - env(safe-area-inset-top, 0px))',
              overflowY: 'auto',
              overscrollBehavior: 'contain',
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <div role="group" aria-label="Pages">
              <p className={MORE_GROUP_LABEL}>Pages</p>
              {more.map((key) => {
                const item = NAV[key];
                const Icon = item.icon;
                const reason = lockReason(key);
                const active = currentPath === item.path;
                if (reason) {
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled
                      aria-disabled="true"
                      className="flex min-h-12 w-full cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-400"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-300"><Icon size={18} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{item.moreLabel}</span>
                        <span className="line-clamp-2 text-[11px] font-medium leading-snug text-slate-500">{reason}</span>
                      </span>
                    </button>
                  );
                }
                return (
                  <button
                    key={key}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => go(key)}
                    className={`flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${
                      active
                        ? 'bg-primary-50 text-primary-700 ring-1 ring-primary-100'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${active ? 'bg-white text-primary-700 shadow-sm' : 'bg-slate-100 text-slate-500'}`}>
                      <Icon size={18} />
                    </span>
                    <span className="min-w-0 flex-1 truncate">{item.moreLabel}</span>
                  </button>
                );
              })}
            </div>

            {links && (
              <div className="mt-1 border-t border-slate-100 pt-1" role="group" aria-label="Share and spectator view">
                <p className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Share &amp; spectator view</p>
                <a
                  href={links.follow}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setShowMore(false)}
                  className={MORE_ROW_BASE}
                >
                  <span className={MORE_ICON_BOX}><Monitor size={17} /></span>
                  <span className="min-w-0 flex-1 truncate">Open spectator view</span>
                </a>
                {canShareTournament && (
                  <>
                    <button type="button" onClick={() => { void copySpectatorLink(); setShowMore(false); }} className={MORE_ROW_BASE}>
                      <span className={MORE_ICON_BOX}><LinkIcon size={17} /></span>
                      <span className="min-w-0 flex-1 truncate">Copy spectator link</span>
                    </button>
                    <button type="button" onClick={() => { void copyRegistrationLink(); setShowMore(false); }} className={MORE_ROW_BASE}>
                      <span className={MORE_ICON_BOX}><ClipboardCheck size={17} /></span>
                      <span className="min-w-0 flex-1 truncate">Copy registration link</span>
                    </button>
                    <button type="button" onClick={() => { void share(); setShowMore(false); }} className={MORE_ROW_BASE}>
                      <span className={MORE_ICON_BOX}><Share2 size={17} /></span>
                      <span className="min-w-0 flex-1 truncate">Share link</span>
                    </button>
                  </>
                )}
                <a
                  href={links.print}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setShowMore(false)}
                  className={MORE_ROW_BASE}
                >
                  <span className={MORE_ICON_BOX}><Printer size={17} /></span>
                  <span className="min-w-0 flex-1 truncate">Print bracket</span>
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom navigation bar: 4 phase-aware tabs + More, 5 equal slots */}
      <nav aria-label="Tournament" className="fixed bottom-0 left-0 right-0 z-50 border-t border-slate-200 bg-white safe-area-pb lg:hidden">
        <div className="flex h-16 items-stretch justify-around">
          {tabs.map((key) => {
            const item = NAV[key];
            const Icon = item.icon;
            const isActive = currentPath === item.path;
            return (
              <button
                key={key}
                type="button"
                data-nav-tab={key}
                aria-current={isActive ? 'page' : undefined}
                title={item.moreLabel}
                onClick={() => go(key)}
                className={`${BOTTOM_ITEM_BASE} ${isActive ? 'text-primary-700' : 'text-slate-500 hover:text-slate-900'}`}
              >
                <span className={`${BOTTOM_ICON_BASE} ${isActive ? BOTTOM_ICON_ACTIVE : 'bg-transparent'}`}>
                  <Icon size={20} strokeWidth={isActive ? 2.5 : 2} />
                </span>
                <span className="max-w-full truncate text-[11px] font-semibold leading-tight">{item.label}</span>
              </button>
            );
          })}
          {/* More button */}
          <button
            type="button"
            onClick={() => setShowMore(!showMore)}
            aria-expanded={showMore}
            title="More"
            data-nav-tab="more"
            className={`${BOTTOM_ITEM_BASE} ${moreActive ? 'text-primary-700' : 'text-slate-500 hover:text-slate-900'}`}
          >
            <span className={`${BOTTOM_ICON_BASE} ${moreActive ? BOTTOM_ICON_ACTIVE : 'bg-transparent'}`}>
              <MoreHorizontal size={20} strokeWidth={moreActive ? 2.5 : 2} />
            </span>
            <span className="max-w-full truncate text-[11px] font-semibold leading-tight">More</span>
          </button>
        </div>
      </nav>
    </>
  );
}
