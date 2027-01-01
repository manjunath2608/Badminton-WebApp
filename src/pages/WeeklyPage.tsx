import { useWeeklyAccess } from '../weekly/useWeeklyAccess';
import { accessKey, type Access } from '../weekly/access';
import { canManageWeeklyGames } from '../types/auth';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  MapPin,
  Plus,
  Repeat2,
  Share2,
  Users,
  Wallet,
} from 'lucide-react';
import { WorkspaceLoading } from '../components/WorkspaceLoading';
import { ClubFooter } from '../components/ClubFooter';
import { ShuttlecockIcon } from '../assets/ShuttlecockIcon';
import { WorkspaceNav } from '../components/WorkspaceNav';
import { AccountMenu } from '../components/AccountMenu';
import { useAuth } from '../components/AuthContext';
import { getAppBaseUrl, shareOrCopyLink } from '../utils/shareLinks';
import { Modal } from '../components/common/Modal';
import { SessionEditor } from '../weekly/SessionEditor';
import { clearManagerStart, managerStart, type WeeklyStart } from '../weekly/weeklyStart';
import { releaseWeeklyPreload } from '../weekly/preloadWeekly';
import { useVenueAccess } from '../weekly/useVenueAccess';
import { useShuttleLog } from '../weekly/useShuttleLog';
import { useWeeklySchedule } from '../weekly/useWeeklySchedule';
import { useWeeklyLedger, useWeeklyStatuses } from '../weekly/useWeeklyMoney';
import {
  clubStats,
  nextWeekBookings,
  recentActivity,
  playerKey,
  sessionDate,
  sessionTimes,
} from '../weekly/club';
import { ScheduleFilters } from '../weekly/ScheduleFilters';
import { SessionBrowser } from '../weekly/SessionBrowser';
import { pastMonthOptions, sessionMonth } from '../weekly/pastSessions';
import { SessionRoster } from '../weekly/SessionRoster';
import { Leaderboard, SkillMix } from '../weekly/Statistics';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { ActivityCardHeader } from '../weekly/ActivityCardHeader';
import { ScrollableList } from '../weekly/ScrollableList';
import { PublicBalance } from '../weekly/PublicBalance';
import { PublicStats } from '../weekly/PublicStats';
import { MemberDirectory } from '../weekly/MemberDirectory';
import { recordPayment, sessionFee } from '../weekly/finance';
import { unfinishedSessions } from '../weekly/unfinished';
import type { Session } from '../weekly/schedule';
import '../weekly/weekly.css';

const Statistics = lazyWithRetry(() => import('../weekly/SessionInsightsPanel').then(m => ({ default: m.Statistics })));
const Payments = lazyWithRetry(() => import('../weekly/Payments').then(m => ({ default: m.Payments })));

function ScheduleLoading() {
  return (
    <div className="wk-schedule-loading" role="status" aria-label="Loading weekly schedule">
      <span /><span /><span />
    </div>
  );
}

export function WeeklyPage({ workspace = false }: { workspace?: boolean }) {
  const { user, appUser } = useAuth();
  const admin = workspace && !!user && canManageWeeklyGames(appUser?.role);
  const owner = admin && appUser?.role === 'owner';
  const uid = admin ? user.uid : undefined;
  return <AccessGate key={JSON.stringify([uid, owner])} uid={uid} owner={owner} />;
}

function AccessGate({ uid, owner }: { uid?: string; owner: boolean }) {
  const { user } = useAuth();
  const initial = uid && user ? managerStart(user) : undefined;
  const { access, error, seed } = useWeeklyAccess(uid, owner, initial);
  useEffect(releaseWeeklyPreload, []);
  useEffect(() => {
    if (initial && user) clearManagerStart(user);
  }, [initial, user]);
  if (error || !access) return <WorkspaceLoading error={error} />;
  // Drop private state and any open editor when a permission changes.
  return <WeeklyBoard key={accessKey(access)} admin={!!uid} owner={owner} access={access} seed={seed} />;
}

function WeeklyBoard({ admin, owner, access, seed }: {
  admin: boolean; owner: boolean; access: Access; seed?: WeeklyStart;
}) {
  const { user, signOut } = useAuth();
  const [initial] = useState(() => admin ? seed as ReturnType<typeof managerStart> : undefined);
  const directory = access.directory !== false;
  const showStatuses = access.statuses !== false;
  const live = useWeeklySchedule(initial, directory);
  const { statuses: liveStatuses, error: statusError } = useWeeklyStatuses(initial?.statuses, showStatuses);
  const { codes: liveCodes, error: venueError } = useVenueAccess(initial?.codes, access.codes !== false);
  const managedWorkspace = admin && live.source !== 'sheet';
  const ready = admin && live.source === 'app';
  const editable = ready && access.sessions !== false;
  const payments = managedWorkspace && access.payments !== false;
  const statistics = admin && access.statistics !== false;
  const book = useWeeklyLedger(payments, initial?.ledger);
  const shuttles = useShuttleLog(managedWorkspace && access.shuttles !== false);
  const log = ready && access.shuttles !== false ? shuttles : undefined;

  // Hand the group snapshot over only after all allowed subscriptions arrive.
  const group = !admin ? seed : undefined;
  const waiting = live.records === null || liveStatuses === null || liveCodes === null;
  const error = live.dbError || live.sheetError || statusError || venueError || book.error;
  const start = waiting && !error && live.source !== 'sheet' ? group : null;
  const board = start ? { ...live, records: start.sessions, members: start.members, source: 'app' } : live;
  const statuses = start?.statuses ?? liveStatuses;
  const venueCodes = start?.codes ?? liveCodes;
  // Tab, range and filters live in the URL (#/weekly?tab=stats,
  // ?range=past&month=2026-12&session=…) so reload, Back and shared
  // links land on the same view. Plain #/weekly still means Schedule.
  const [searchParams, setSearchParams] = useSearchParams();
  const updateParams = (patch: Record<string, string | null>, replace = false) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(patch)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, { replace });
  const tabParam = searchParams.get('tab') ?? '';
  const tab = tabParam ? tabParam.charAt(0).toUpperCase() + tabParam.slice(1) : 'Schedule';
  const setTab = (name: string) =>
    updateParams({ tab: name === 'Schedule' ? null : name.toLowerCase() });
  const range = searchParams.get('range') ?? 'upcoming';
  const setRange = (value: string) =>
    updateParams({
      range: value === 'upcoming' ? null : value,
      month: value === 'past' ? searchParams.get('month') : null,
      session: null,
    });
  const venue = searchParams.get('venue') ?? '';
  const setVenue = (value: string) => updateParams({ venue: value || null, session: null });
  const query = searchParams.get('q') ?? '';
  const setQuery = (value: string) => updateParams({ q: value || null }, true);
  const pastMonth = searchParams.get('month') ?? '';
  const setPastMonth = (value: string) => updateParams({ month: value || null, session: null });
  const expanded = searchParams.get('session');
  const setExpanded = (id: string | null) => updateParams({ session: id });
  const [editing, setEditing] = useState<{ id: string; session?: Session } | null>(
      null,
    );
  const [repeat, setRepeat] = useState<ReturnType<
    typeof nextWeekBookings
  > | null>(null);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [payId, setPayId] = useState('');
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const [includeUpcoming, setIncludeUpcoming] = useState(true);
  if (board.records === null || board.source === 'loading' || statuses === null || venueCodes === null || book.waitingForLedger) {
    return <WorkspaceLoading error={error} />;
  }
  const all = board.records,
    active = Object.fromEntries(
      Object.entries(all).filter(([, s]) => !s.archived),
    );
  const activity = recentActivity(all, board.members, now, includeUpcoming, admin);
  const ended = (s: Session) => (sessionTimes(s)?.end ?? Infinity) <= now;
  const counted = Object.fromEntries(
    Object.entries(all).filter(([, s]) => !s.archived || ended(s)),
  );
  const stats = clubStats(counted, board.members);
  const sorted = Object.entries(active).sort(
    ([, a], [, b]) =>
      a.startsAt.localeCompare(b.startsAt) || a.venue.localeCompare(b.venue),
  );
  const upcoming = sorted.filter(([, s]) => !ended(s));
  const past = sorted.filter(([, s]) => ended(s)).reverse();
  const archived = Object.entries(all)
    .filter(([, s]) => s.archived)
    .sort(([, a], [, b]) => b.startsAt.localeCompare(a.startsAt));
  const scheduleVenues = [
    ...new Set(Object.values(editable ? all : active).map((s) => s.venue)),
  ].sort();
  // Public and admin share the same schedule: Upcoming/Past for everyone.
  // Admins get Unfinished (unpaid players or shuttles not logged) instead
  // of Archived in the toggle; archived stays reachable via a small link
  // and old range=archived / range=unpaid links map gracefully.
  const normalizedRange =
    range === 'unpaid' ? 'unfinished' : range;
  const effectiveRange =
    (normalizedRange === 'archived' || normalizedRange === 'unfinished') && !editable
      ? 'upcoming'
      : normalizedRange;
  const unfinished = editable
    ? unfinishedSessions(sorted, book.ledger, shuttles.usage, now)
    : { items: [] as [string, Session][], info: {} };
  const rangeItems =
    effectiveRange === 'past'
      ? past
      : effectiveRange === 'archived' && editable
        ? archived
        : effectiveRange === 'unfinished' && editable
          ? unfinished.items
          : upcoming;
  const items = rangeItems.filter(([, s]) => {
    if (effectiveRange === 'past' && pastMonth && sessionMonth(s) !== pastMonth)
      return false;
    if (venue && s.venue !== venue) return false;
    const term = query.trim().toLocaleLowerCase('sv');
    if (!term) return true;
    const date = sessionDate(s, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return [s.venue, s.startsAt, date, s.players, s.waitlist ?? ''].some(
      (value) => value.toLocaleLowerCase('sv').includes(term),
    );
  });
  const selected =
    items.find(([id]) => id === expanded) ??
    items.find(([, s]) => !s.cancelled) ??
    items[0];
  const [id, s] = selected ?? [];
  const recent = sorted
    .flatMap(([id, s]) =>
      s.cancelled
        ? []
        : Object.entries(s.signups ?? {}).map(([key, p]) => ({
            ...p,
            key: id + key,
            s,
          })),
    )
    .sort((a, b) => b.at - a.at);
  async function act(fn: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage('');
    try {
      await fn();
      setMessage(success);
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : 'Could not save. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  function filterVenue(value: string) {
    setVenue(value); // also clears the selected session in the URL
  }
  async function confirmRosterPayment(
    id: string,
    session: Session,
    name: string,
  ) {
    if (!payments || !ready || !book.ledger)
      throw Error('The payment ledger is unavailable.');
    const expected = book.ledger.payments?.[id]?.[playerKey(name)];
    const fee = sessionFee(id, session, book.ledger);
    // Event-handler timestamp, not render: purity rule false positive here.
    // eslint-disable-next-line react-hooks/purity
    const at = Date.now();
    await book.change((current) => {
      if (sessionFee(id, session, current) !== fee)
        throw Error(
          'The fee changed. Please check the session fee and try again.',
        );
      return recordPayment(
        current,
        id,
        name,
        'external',
        expected,
        at,
        session,
      );
    });
  }
  const rosterFor = (rosterId: string, rosterSession: Session) => (
    <SessionRoster
      key={'roster:' + rosterId}
      id={rosterId}
      session={rosterSession}
      shuttles={log}
      statuses={statuses}
      showStatuses={showStatuses}
      showLevels={directory}
      allowCancellation={editable && payments}
      venueCodes={venueCodes}
      otherSessions={sorted.filter(
        ([key, booking]) =>
          key !== rosterId &&
          !booking.cancelled &&
          booking.startsAt === rosterSession.startsAt,
      )}
      ownerId={editable ? user?.uid : undefined}
      directory={stats.directory}
      members={board.members}
      fee={
        book.ledger ? sessionFee(rosterId, rosterSession, book.ledger) : undefined
      }
      removalPayments={payments && ready ? book.ledger ? book.ledger.payments?.[rosterId] ?? {} : null : undefined}
      onRemovePlayer={editable && payments ? (request, choice) => book.removePlayer(rosterId, request, choice) : undefined}
      onConfirmPayment={
        payments && ready && book.ledger
          ? (name) => confirmRosterPayment(rosterId, rosterSession, name)
          : undefined
      }
      onSave={
        editable
          ? (value) => board.saveSession(rosterId, value, rosterSession.revision)
          : undefined
      }
      onEdit={
        editable
          ? () => {
              setEditing({ id: rosterId, session: rosterSession });
              setRepeat(null);
            }
          : undefined
      }
      onArchive={() =>
        void act(
          () =>
            board.saveSession(
              rosterId,
              {
                ...rosterSession,
                archived: !rosterSession.archived,
                revision: rosterSession.revision + 1,
              },
              rosterSession.revision,
            ),
          rosterSession.archived
            ? 'Session restored.'
            : 'Session archived. You have 7 days to restore it.',
        )
      }
      onPayments={payments && ready ? () => {
        setPayId(rosterId);
        setTab('Payments');
      } : undefined}
    />
  );
  const tabs = [
    { name: 'Schedule', icon: CalendarDays },
    ...(directory ? [{ name: 'Players', icon: Users }] : []),
    ...(!admin && access.balances !== false ? [{ name: 'Balance', icon: Wallet }] : []),
    ...(statistics ? [{ name: 'Statistics', icon: BarChart3 }] : []),
    ...(!admin ? [{ name: 'Stats', icon: BarChart3 }] : []),
    ...(payments ? [{ name: 'Payments', icon: Wallet }] : []),
  ];
  const currentTab = tabs.some((item) => item.name === tab) ? tab : 'Schedule';
  return (
    <main className={admin ? 'wk wk-owner' : 'wk wk-public'}>
      <div className="wk-top">
        <div className="wk-bound wk-top-inner">
          <a
            href={admin ? '#/weekly/manage' : '#/weekly'}
            className="wk-brand"
            aria-label={admin ? 'Weekly badminton workspace' : 'Shuttle Smashers group schedule'}
          >
            <img
              src={import.meta.env.BASE_URL + 'shuttle-smashers-logo.jpg'}
              alt=""
            />
            <span>
              Shuttle Smashers <small>Badminton club</small>
            </span>
          </a>
          {admin && <WorkspaceNav />}
          <div className="wk-actions">
            {admin ? (
              <AccountMenu onSignOut={signOut} />
            ) : user ? (
              <a href="#/">
                Club home <ArrowUpRight size={13} />
              </a>
            ) : (
              <a href="#/login">
                Owner sign in <ArrowUpRight size={13} />
              </a>
            )}
            <button
              className="wk-share"
              aria-label="Share group link"
              onClick={async () => {
                const queryString = searchParams.toString();
                const url = getAppBaseUrl() + '#/weekly' + (queryString ? '?' + queryString : '');
                const result = await shareOrCopyLink({
                  url,
                  title: 'Shuttle Smashers weekly badminton',
                });
                setMessage(
                  result === 'copied'
                    ? 'Group link copied.'
                    : result === 'failed'
                      ? url
                      : '',
                );
              }}
            >
              <Share2 size={15} />
              <span>Share</span>
            </button>
          </div>
        </div>
      </div>
      <div className="wk-bound wk-main">
        <header className="wk-masthead">
          <div>
            <h1>Weekly badminton<span className="wk-title-shuttle" aria-hidden="true"><ShuttlecockIcon size={40} /></span></h1>
            <p>
              <MapPin size={14} /> Stockholm time
            </p>
          </div>
          <nav className="wk-nav" aria-label="Weekly board">
            {tabs.map((t) => (
              <button
                key={t.name}
                disabled={t.name === 'Payments' && !ready}
                aria-current={t.name === currentTab ? 'page' : undefined}
                onClick={() => {
                  setPayId('');
                  setTab(t.name);
                  setMessage('');
                }}
              >
                <t.icon size={16} />
                {t.name}
              </button>
            ))}
          </nav>
        </header>
        {message && (
          <p className="wk-notice" role="status">
            {message}
          </p>
        )}
        {(board.sheetError || board.dbError || statusError || book.error) && (
          <p className="wk-notice" role="alert">
            {board.sheetError || board.dbError || statusError || book.error}{' '}
            <button onClick={board.retry}>Retry</button>
          </p>
        )}
        {admin && access.sessions !== false && access.players !== false && board.source === 'sheet' && (
          <div className="wk-notice">
            The schedule is linked to Google Sheets. Import it once to manage
            sessions here.{' '}
            <button
              disabled={busy || !board.canImport}
              onClick={() => void act(board.importSheet, 'Schedule imported.')}
            >
              Import and manage in app
            </button>
          </div>
        )}
        {currentTab === 'Schedule' && (
          <>
            <section className="wk-schedule">
              <div className="wk-schedule-toolbar">
                <h2>Session schedule</h2>
                <ScheduleFilters
                  range={effectiveRange}
                  venue={venue}
                  venues={scheduleVenues}
                  canViewArchive={editable}
                  month={pastMonth}
                  months={pastMonthOptions(past)}
                  onRange={setRange}
                  onVenue={filterVenue}
                  onMonth={setPastMonth}
                />
                {managedWorkspace && access.sessions !== false && (
                  <div className="wk-actions wk-schedule-actions">
                    {sorted.length > 0 && (
                      <button
                        className="wk-mini"
                        type="button"
                        title="Repeat latest week"
                        aria-label="Repeat latest week"
                        disabled={!editable}
                        onClick={() => {
                          setEditing(null);
                          setRepeat(nextWeekBookings(all));
                        }}
                      >
                        <Repeat2 size={16} />
                      </button>
                    )}
                    <button
                      className="wk-btn"
                      disabled={!editable}
                      onClick={() => {
                        setRepeat(null);
                        setEditing({ id: crypto.randomUUID() });
                      }}
                    >
                      <Plus size={15} />
                      New session
                    </button>
                  </div>
                )}
              </div>
              {editable && repeat && (
                <Modal
                  isOpen
                  onClose={() => {
                    if (!busy) setRepeat(null);
                  }}
                  title="Repeat latest week"
                >
                  <div className="wk wk-form-sheet wk-repeat-sheet">
                    <p>
                      Create {repeat.length} empty sessions for the week of{' '}
                      {repeat.at(-1)?.session.startsAt.slice(0, 10)}?
                    </p>
                    <button
                      className="wk-btn"
                      disabled={busy}
                      onClick={() =>
                        void act(async () => {
                          await board.repeatWeek(repeat);
                          setRepeat(null);
                          setRange('upcoming');
                          setVenue('');
                          setQuery('');
                        }, 'Next week’s sessions created.')
                      }
                    >
                      Create sessions
                    </button>{' '}
                    <button
                      className="wk-mini"
                      disabled={busy}
                      onClick={() => setRepeat(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </Modal>
              )}
              {editable && (
                <p className="wk-archived-link">
                  <button
                    type="button"
                    onClick={() => setRange(effectiveRange === 'archived' ? 'upcoming' : 'archived')}
                  >
                    {effectiveRange === 'archived' ? '← Back to schedule' : 'Archived sessions'}
                  </button>
                </p>
              )}
              <div className="wk-planner">
                <div className="wk-agenda-column">
                  <SessionBrowser
                    items={items}
                    selected={selected?.[0]}
                    onSelect={setExpanded}
                    query={query}
                    onQuery={setQuery}
                    loaded={!!board.records}
                    pastPayments={showStatuses && effectiveRange === 'past' ? { statuses, payments: book.ledger?.payments } : undefined}
                    unfinished={effectiveRange === 'unfinished' ? unfinished.info : undefined}
                  />
                </div>
                <div className="wk-booking">
                  {editable && editing && (
                    <SessionEditor
                      key={'editor:' + editing.id}
                      initial={editing.session}
                      defaultVenue={venue}
                      sessions={all}
                      onClose={() => setEditing(null)}
                      onSave={async (s) => {
                        await board.saveSession(
                          editing.id,
                          s,
                          editing.session?.revision ?? 0,
                        );
                        setVenue('');
                        setQuery('');
                        setRange(
                          s.archived
                            ? 'archived'
                            : ended(s)
                              ? 'past'
                              : 'upcoming',
                        );
                        setExpanded(editing.id);
                      }}
                    />
                  )}
                  {id && s && rosterFor(id, s)}
                  {!items.length && (
                    <div className="wk-empty" role="status">
                      <p>{effectiveRange === 'unfinished' && !query && !venue
                        ? 'All finished 🎉 No unpaid players and shuttles are logged.'
                        : 'No sessions match this view.'}</p>
                      {(query || venue || pastMonth) && (
                        <button
                          className="wk-mini"
                          onClick={() =>
                            updateParams({ q: null, venue: null, month: null, session: null })
                          }
                        >
                          Clear filters
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>
            {(activity.ranked.length > 0 || recent.length > 0) && <aside className="wk-insights" aria-label="Club activity">
              {activity && <Leaderboard
                activity={activity}
                includeUpcoming={includeUpcoming}
                onIncludeUpcoming={setIncludeUpcoming}
              />}
              {(statistics || directory) && <SkillMix stats={stats} />}
              {recent.length > 0 && (
                <section className="wk-panel wk-activity-card wk-signups">
                  <ActivityCardHeader
                    title="Recent signups"
                    icon={Activity}
                    count={recent.length}
                    unit={
                      recent.length === 1
                        ? 'recorded signup'
                        : 'recorded signups'
                    }
                  />
                  <ScrollableList
                    items={recent}
                    label="recent signups"
                    renderItem={(p) => (
                      <li className="wk-history" key={p.key}>
                        <strong>{p.name}</strong>
                        <span>
                          {p.s.venue} ·{' '}
                          <time dateTime={p.s.startsAt.slice(0, 10)}>
                            {sessionDate(p.s, {
                              day: 'numeric',
                              month: 'short',
                            })}
                          </time>
                        </span>
                      </li>
                    )}
                  />
                </section>
              )}
            </aside>}
          </>
        )}
        <Suspense fallback={<ScheduleLoading />}>
          {currentTab === 'Balance' && !admin && <PublicBalance />}
          {currentTab === 'Players' && (
            <MemberDirectory
              showStatistics={statistics || !admin}
              stats={stats}
              members={board.members}
              onSave={ready && access.players !== false ? board.saveMember : undefined}
            />
          )}
          {currentTab === 'Stats' && !admin && (
            <>
              <PublicStats
                sessions={board.records}
                stats={stats}
                now={now}
                showSkillTiers={directory}
                showCancellations={access.cancellations !== false}
              />
              <Statistics sessions={active} now={now} workspace={false} />
            </>
          )}
          {currentTab === 'Statistics' && (
            <Statistics sessions={board.records} now={now} workspace={admin}
              shuttles={log}
              owner={ready && owner}
              ledger={ready && payments ? book.ledger : undefined} ledgerError={book.error} />
          )}
          {currentTab === 'Payments' && payments && ready && (
            <Payments
              key={payId || 'wallet'}
              openSession={!!payId}
              book={book}
              sessions={all}
              stats={stats}
              initialId={
                payId || upcoming.find(([, s]) => !s.cancelled)?.[0] || ''
              }
            />
          )}
        </Suspense>
        <ClubFooter />
      </div>
    </main>
  );
}
