import { useNavigate, useLocation, useParams } from 'react-router-dom';
import { LayoutDashboard, Users, Grid3X3, Trophy, BarChart3, Timer, Settings, MoreHorizontal, Share2, History, Megaphone, Gauge, Monitor, Link as LinkIcon, ClipboardCheck, Printer, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { usePermissions } from '../hooks/usePermissions';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { getKnockoutStageGate } from '../utils/tournamentStageGates';
import { useShareLinks } from '../hooks/useShareLinks';

const navItems = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, path: '/dashboard' },
  { key: 'registration', label: 'Teams', icon: Users, path: '/registration' },
  { key: 'operations', label: 'Ops', icon: Gauge, path: '/operations' },
  { key: 'groups', label: 'Groups', icon: Grid3X3, path: '/groups' },
  { key: 'knockout', label: 'Knockout', icon: Trophy, path: '/knockout' },
];

const allMoreItems: { key: string; label: string; icon: LucideIcon; path: string; adminOnly?: boolean; shareOnly?: boolean }[] = [
  { key: 'courts', label: 'Courts', icon: Timer, path: '/courts' },
  { key: 'stats', label: 'Stats', icon: BarChart3, path: '/stats' },
  { key: 'announcements', label: 'Announcements', icon: Megaphone, path: '/announcements' },
  { key: 'share', label: 'Share & QR codes', icon: Share2, path: '/share', shareOnly: true },
  { key: 'history', label: 'History', icon: History, path: '/history' },
  { key: 'setup', label: 'Advanced Settings', icon: Settings, path: '/setup', adminOnly: true },
];

const MORE_ROW_BASE = 'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100';
const MORE_ICON_BOX = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';

const BOTTOM_ITEM_BASE = 'flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400';
const BOTTOM_ICON_BASE = 'flex h-8 w-11 items-center justify-center rounded-lg transition-all';

export function BottomNav() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [showMore, setShowMore] = useState(false);
  const { canEditSettings, canShareTournament } = usePermissions();
  const tournament = useTournamentStore((s) => id ? s.tournaments[id] : undefined);
  const groupsRecord = useGroupStore((s) => s.groups);
  const matchesRecord = useMatchStore((s) => s.matches);
  const pairsRecord = usePairStore((s) => s.pairs);
  const { links, copySpectatorLink, copyRegistrationLink, share } = useShareLinks(id);

  if (!id) return null;

  const basePath = `/tournament/${id}`;
  const routeSuffix = location.pathname.replace(basePath, '');
  const currentPath = !routeSuffix || routeSuffix === '/' ? '/dashboard' : routeSuffix;
  const moreItems = allMoreItems.filter(item => (
    (!item.adminOnly || canEditSettings)
    && (!item.shareOnly || canShareTournament)
  ));
  const groups = tournament
    ? Object.values(groupsRecord).filter((group) => group.tournamentId === tournament.id)
    : [];
  const matches = tournament
    ? Object.values(matchesRecord).filter((match) => match.tournamentId === tournament.id)
    : [];
  const pairs = tournament
    ? Object.values(pairsRecord).filter((pair) => pair.tournamentId === tournament.id && pair.isActive)
    : [];
  const configuredAdvancersPerGroup = tournament?.settings.pairsAdvancingPerGroup || 1;
  const knockoutAdvancersPerGroup = groups.length === 1
    ? Math.max(2, configuredAdvancersPerGroup)
    : configuredAdvancersPerGroup;
  const knockoutGate = tournament
    ? getKnockoutStageGate(tournament, groups, matches, pairs, knockoutAdvancersPerGroup)
    : { allowed: false, reason: 'Tournament unavailable' };

  return (
    <>
      {/* More menu overlay */}
      {showMore && (
        <div className="fixed inset-0 z-40 bg-slate-950/10 backdrop-blur-[1px] lg:hidden" onClick={() => setShowMore(false)}>
          <div
            className="absolute inset-x-3 rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xl shadow-slate-950/15 animate-fadeIn dark:border-slate-700 dark:bg-slate-900 dark:shadow-black/40 sm:left-auto sm:w-72"
            style={{
              bottom: 'calc(4.75rem + env(safe-area-inset-bottom, 0px))',
              maxHeight: 'calc(100dvh - 4.75rem - env(safe-area-inset-bottom, 0px) - 4.5rem - env(safe-area-inset-top, 0px))',
              overflowY: 'auto',
              overscrollBehavior: 'contain',
            }}
            onClick={(event) => event.stopPropagation()}
          >
            {moreItems.map(item => (
              <button
                key={item.key}
                type="button"
                onClick={() => { navigate(`${basePath}${item.path}`); setShowMore(false); }}
                className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${
                  currentPath === item.path
                    ? 'bg-primary-50 text-primary-700 ring-1 ring-primary-100 dark:bg-primary-900/30 dark:text-primary-300 dark:ring-primary-800/60'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  currentPath === item.path
                    ? 'bg-white text-primary-700 shadow-sm dark:bg-primary-950/40 dark:text-primary-200'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}>
                  <item.icon size={17} />
                </span>
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              </button>
            ))}

            {links && (
              <div className="mt-1 border-t border-slate-100 pt-1 dark:border-slate-800" role="group" aria-label="Share and spectator view">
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

      {/* Bottom navigation bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 border-t border-slate-200/80 bg-white/95 shadow-[0_-10px_28px_rgba(15,23,42,0.08)] backdrop-blur-xl safe-area-pb dark:border-slate-800 dark:bg-slate-950/95 lg:hidden">
        <div className="flex h-16 items-stretch justify-around px-1">
          {navItems.map(item => {
            const isActive = currentPath === item.path;
            const lockReason = item.key === 'knockout' && !knockoutGate.allowed ? knockoutGate.reason : undefined;
            return (
              <button
                key={item.key}
                type="button"
                disabled={!!lockReason}
                title={lockReason || item.label}
                onClick={() => navigate(`${basePath}${item.path}`)}
                className={`${BOTTOM_ITEM_BASE} ${
                  lockReason
                    ? 'cursor-not-allowed text-slate-400/80 dark:text-slate-600'
                    : isActive
                    ? 'text-primary-700 dark:text-primary-300'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <span className={`${BOTTOM_ICON_BASE} ${
                  lockReason
                    ? 'bg-transparent'
                    : isActive
                    ? 'bg-primary-50 shadow-sm ring-1 ring-primary-100 dark:bg-primary-900/35 dark:ring-primary-800/60'
                    : 'bg-transparent'
                }`}>
                  <item.icon size={20} strokeWidth={isActive ? 2.5 : 2} />
                </span>
                <span className={`max-w-full truncate text-[11px] font-semibold leading-tight max-[359px]:text-[10px] ${isActive ? 'text-current' : ''}`}>{item.label}</span>
              </button>
            );
          })}
          {/* More button */}
          <button
            type="button"
            onClick={() => setShowMore(!showMore)}
            aria-expanded={showMore}
            title="More"
            className={`${BOTTOM_ITEM_BASE} ${
              moreItems.some(i => currentPath === i.path) || showMore
                ? 'text-primary-700 dark:text-primary-300'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <span className={`${BOTTOM_ICON_BASE} ${
              moreItems.some(i => currentPath === i.path) || showMore
                ? 'bg-primary-50 shadow-sm ring-1 ring-primary-100 dark:bg-primary-900/35 dark:ring-primary-800/60'
                : 'bg-transparent'
            }`}>
              <MoreHorizontal size={20} />
            </span>
            <span className="max-w-full truncate text-[11px] font-semibold leading-tight max-[359px]:text-[10px]">More</span>
          </button>
        </div>
      </nav>
    </>
  );
}
