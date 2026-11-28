import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  CheckCheck,
  ChevronDown,
  MapPin,
  Plus,
  Repeat2,
  Share2,
  SlidersHorizontal,
  Users,
  Wallet,
} from 'lucide-react';
import { WorkspaceNav } from '../components/WorkspaceNav';
import { AccountMenu } from '../components/AccountMenu';
import { useAuth } from '../components/AuthContext';
import { getAppBaseUrl, shareOrCopyLink } from '../utils/shareLinks';
import { Modal } from '../components/common/Modal';
import { SessionEditor } from '../weekly/SessionEditor';
import { useVenueAccess } from '../weekly/useVenueAccess';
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
import { SessionBrowser } from '../weekly/SessionBrowser';
import { SessionRoster } from '../weekly/SessionRoster';
import { Leaderboard, SkillMix, Statistics } from '../weekly/Statistics';
import { ActivityCardHeader } from '../weekly/ActivityCardHeader';
import { PagedList } from '../weekly/PagedList';
import { MemberDirectory } from '../weekly/MemberDirectory';
import { Payments } from '../weekly/Payments';
import { recordPayment, sessionFee } from '../weekly/finance';
import type { Session } from '../weekly/schedule';
import '../weekly/weekly.css';

export function WeeklyPage({ workspace = false }: { workspace?: boolean }) {
  const board = useWeeklySchedule(),
    { appUser, user, signOut } = useAuth(),
    { statuses, error: statusError } = useWeeklyStatuses();
  const admin = workspace && !!user && appUser?.role === 'owner';
  const editable = admin && board.source === 'app';
  const book = useWeeklyLedger(editable);
  const venueCodes = useVenueAccess();
  const [tab, setTab] = useState('Schedule'),
    [range, setRange] = useState('upcoming'),
    [venue, setVenue] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null),
    [editing, setEditing] = useState<{ id: string; session?: Session } | null>(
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
  const all = board.records ?? {},
    active = Object.fromEntries(
      Object.entries(all).filter(([, s]) => !s.archived),
    );
  const [includeUpcoming, setIncludeUpcoming] = useState(true);
  const activity = recentActivity(all, board.members, now, includeUpcoming);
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
  const effectiveRange =
    range === 'archived' && (!editable || !archived.length)
      ? 'upcoming'
      : range;
  const rangeItems =
    effectiveRange === 'past'
      ? past
      : effectiveRange === 'archived' && editable
        ? archived
        : upcoming;
  const items = rangeItems.filter(([, s]) => {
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
    setVenue(value);
    setExpanded(null);
  }
  async function changeRosterPayment(
    id: string,
    session: Session,
    name: string,
    status: 'paid' | 'unpaid',
  ) {
    if (!editable || !book.ledger)
      throw Error('The payment ledger is unavailable.');
    const expected = book.ledger.payments?.[id]?.[playerKey(name)];
    const fee = sessionFee(id, session, book.ledger);
    if (status === 'unpaid' && expected?.status !== 'paid')
      throw Error(
        'Check the latest payment status before reversing this payment.',
      );
    const at = Date.now();
    await book.change((current) => {
      if (status === 'paid' && sessionFee(id, session, current) !== fee)
        throw Error(
          'The fee changed. Please check the session fee and try again.',
        );
      return recordPayment(
        current,
        id,
        name,
        status === 'paid' ? 'external' : 'unpaid',
        expected,
        at,
        session,
      );
    });
  }
  const currentTab = tab === 'Payments' && !editable ? 'Schedule' : tab;
  const tabs = [
    { name: 'Schedule', icon: CalendarDays },
    { name: 'Players', icon: Users },
    { name: 'Statistics', icon: BarChart3 },
    ...(editable ? [{ name: 'Payments', icon: Wallet }] : []),
  ];
  return (
    <main className={admin ? 'wk wk-owner' : 'wk'}>
      <div className="wk-top">
        <div className="wk-bound wk-top-inner">
          <a
            href="#/weekly"
            className="wk-brand"
            aria-label="Shuttle Smashers group schedule"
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
                const url = getAppBaseUrl() + '#/weekly';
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
            <h1>Weekly badminton</h1>
            <p>
              <MapPin size={14} /> Stockholm time
            </p>
          </div>
          <nav className="wk-nav" aria-label="Weekly board">
            {tabs.map((t) => (
              <button
                key={t.name}
                aria-current={t.name === currentTab ? 'page' : undefined}
                onClick={() => {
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
        {admin && board.source === 'sheet' && (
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
                <button
                  type="button"
                  className="wk-filter-toggle"
                  aria-expanded={filtersOpen}
                  aria-controls="wk-session-filters"
                  onClick={() => setFiltersOpen(!filtersOpen)}
                >
                  <SlidersHorizontal size={16} />
                  {effectiveRange === 'past'
                    ? 'Past'
                    : effectiveRange === 'archived'
                      ? 'Archived'
                      : 'Upcoming'}
                  {venue && <span> · {venue}</span>}
                  <ChevronDown size={14} />
                </button>
                <div
                  id="wk-session-filters"
                  className={'wk-filters' + (filtersOpen ? ' is-open' : '')}
                >
                  <div
                    className="wk-segment"
                    role="group"
                    aria-label="Session dates"
                  >
                    {[
                      ['upcoming', 'Upcoming'],
                      ['past', 'Past'],
                      ...(editable && archived.length
                        ? [['archived', 'Archived']]
                        : []),
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        aria-pressed={effectiveRange === key}
                        onClick={() => {
                          setRange(key);
                          setExpanded(null);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div
                    className="wk-venue-choices"
                    role="group"
                    aria-label="Filter by venue"
                  >
                    {['', ...scheduleVenues].map((v) => (
                      <button
                        type="button"
                        key={v}
                        aria-pressed={venue === v}
                        onClick={() => filterVenue(v)}
                      >
                        {v || 'All venues'}
                      </button>
                    ))}
                  </div>
                  <label className="wk-mobile-venue">
                    <select
                      aria-label="Filter by venue"
                      value={venue}
                      onChange={(e) => filterVenue(e.target.value)}
                    >
                      <option value="">All venues</option>
                      {scheduleVenues.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={15} aria-hidden="true" />
                  </label>
                </div>
                {editable && (
                  <div className="wk-actions wk-schedule-actions">
                    {sorted.length > 0 && (
                      <button
                        className="wk-mini"
                        type="button"
                        title="Repeat latest week"
                        aria-label="Repeat latest week"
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
              <div
                className={
                  'wk-planner' +
                  (rangeItems.length <= 4 ? ' wk-short-agenda' : '')
                }
              >
                <div className="wk-agenda-column">
                  <SessionBrowser
                    items={items}
                    selected={selected?.[0]}
                    onSelect={setExpanded}
                    query={query}
                    onQuery={setQuery}
                    loaded={!!board.records}
                  />
                </div>
                <div className="wk-booking">
                  {editable && editing && (
                    <SessionEditor
                      key={'editor:' + editing.id}
                      initial={editing.session}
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
                  {id && s && (
                    <SessionRoster
                      key={'roster:' + id}
                      id={id}
                      session={s}
                      statuses={statuses}
                      venueCodes={venueCodes}
                      otherSessions={sorted.filter(
                        ([key, booking]) =>
                          key !== id &&
                          !booking.cancelled &&
                          booking.startsAt === s.startsAt,
                      )}
                      ownerId={editable ? user?.uid : undefined}
                      directory={stats.directory}
                      fee={
                        book.ledger ? sessionFee(id, s, book.ledger) : undefined
                      }
                      onPaymentChange={
                        editable && book.ledger
                          ? (name, status) =>
                              changeRosterPayment(id, s, name, status)
                          : undefined
                      }
                      onSave={
                        editable
                          ? (value) => board.saveSession(id, value, s.revision)
                          : undefined
                      }
                      onEdit={
                        editable
                          ? () => {
                              setEditing({ id, session: s });
                              setRepeat(null);
                            }
                          : undefined
                      }
                      onArchive={() =>
                        void act(
                          () =>
                            board.saveSession(
                              id,
                              {
                                ...s,
                                archived: !s.archived,
                                revision: s.revision + 1,
                              },
                              s.revision,
                            ),
                          s.archived
                            ? 'Session restored.'
                            : 'Session archived. Find it under Archived.',
                        )
                      }
                      onPayments={() => {
                        setPayId(id);
                        setTab('Payments');
                      }}
                    />
                  )}
                  {!items.length && (
                    <div className="wk-empty" role="status">
                      <p>
                        {board.records
                          ? 'No sessions match this view.'
                          : 'Loading sessions…'}
                      </p>
                      {board.records && (query || venue) && (
                        <button
                          className="wk-mini"
                          onClick={() => {
                            setQuery('');
                            setVenue('');
                          }}
                        >
                          Clear filters
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>
            <aside className="wk-insights" aria-label="Club activity">
              <Leaderboard
                activity={activity}
                includeUpcoming={includeUpcoming}
                onIncludeUpcoming={setIncludeUpcoming}
              />
              <SkillMix stats={stats} />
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
                  <PagedList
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
            </aside>
          </>
        )}
        {currentTab === 'Players' && (
          <MemberDirectory
            stats={stats}
            members={board.members}
            onSave={editable ? board.saveMember : undefined}
          />
        )}
        {currentTab === 'Statistics' && (
          <>
            <div className="wk-metric-grid wk-stat-metrics">
              {[
                {
                  label: 'Sessions',
                  value: stats.total,
                  icon: CalendarDays,
                  detail:
                    upcoming.filter(([, s]) => !s.cancelled).length +
                    ' upcoming',
                },
                {
                  label: 'Player signups',
                  value: stats.slots,
                  icon: CheckCheck,
                  detail: 'Across all sessions',
                },
                {
                  label: 'Avg. roster size',
                  value: Number(stats.average.toFixed(1)),
                  icon: Activity,
                  detail: 'Per populated roster',
                },
                {
                  label: 'Active venues',
                  value: stats.venues.length,
                  icon: MapPin,
                  detail: stats.venues.join(' · '),
                },
              ].map((k) => (
                <section className="wk-panel wk-activity-card" key={k.label}>
                  <ActivityCardHeader
                    title={k.label}
                    icon={k.icon}
                    count={board.records ? k.value : '—'}
                    description={board.records ? k.detail : 'Loading…'}
                  />
                </section>
              ))}
            </div>
            <Statistics
              activity={activity}
              stats={stats}
              sessions={counted}
              includeUpcoming={includeUpcoming}
              onIncludeUpcoming={setIncludeUpcoming}
            />
          </>
        )}
        {currentTab === 'Payments' && editable && (
          <Payments
            book={book}
            sessions={all}
            stats={stats}
            initialId={
              payId || upcoming.find(([, s]) => !s.cancelled)?.[0] || ''
            }
          />
        )}
      </div>
    </main>
  );
}
