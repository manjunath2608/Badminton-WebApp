import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  CheckCheck,
  Clock3,
  MapPin,
  Plus,
  Repeat2,
  Share2,
  Users,
  Wallet,
} from 'lucide-react';
import { WorkspaceNav } from '../components/WorkspaceNav';
import { AccountMenu } from '../components/AccountMenu';
import { useAuth } from '../components/AuthContext';
import { getAppBaseUrl, shareOrCopyLink } from '../utils/shareLinks';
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
import { SessionRoster } from '../weekly/SessionRoster';
import { Leaderboard, SkillMix, Statistics } from '../weekly/Statistics';
import { PagedList } from '../weekly/PagedList';
import { MemberDirectory } from '../weekly/MemberDirectory';
import { Payments } from '../weekly/Payments';
import { recordPayment, sessionFee } from '../weekly/finance';
import type { Session } from '../weekly/schedule';
import '../weekly/weekly.css';

export function WeeklyPage({workspace=false}:{workspace?:boolean}) {
  const board = useWeeklySchedule(),
    { appUser, user, signOut } = useAuth(),
    { statuses, error: statusError } = useWeeklyStatuses();
  const admin =
    workspace && !!user && appUser?.role === 'owner';
  const editable = admin && board.source === 'app';
  const book = useWeeklyLedger(editable);
  const venueCodes = useVenueAccess();
  const [tab, setTab] = useState('Schedule'),
    [range, setRange] = useState('upcoming'),
    [venue, setVenue] = useState('');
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
  const past = sorted
    .filter(([, s]) => ended(s))
    .reverse();
  const archived = Object.entries(all).filter(([, s]) => s.archived);
  const scheduleVenues = [...new Set(Object.values(all).map(s => s.venue))].sort();
  const items = (
    range === 'past'
      ? past
      : range === 'archived' && admin
        ? archived
        : upcoming
  ).filter(([, s]) => !venue || s.venue === venue);
  const open =
    expanded === null ? items.find(([, s]) => !s.cancelled)?.[0] : expanded;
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
  async function confirmPaid(id: string, session: Session, name: string) {
    if (!editable || !book.ledger) throw Error('The payment ledger is unavailable.');
    const expected = book.ledger.payments?.[id]?.[playerKey(name)];
    const fee = sessionFee(id, session, book.ledger);
    const at = Date.now();
    await book.change(current => {
      if (sessionFee(id, session, current) !== fee) throw Error('The fee changed. Please check the session fee and try again.');
      return recordPayment(current, id, name, 'external', expected, at, session);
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
    <main className="wk">
      <div className="wk-top">
        <div className="wk-bound wk-top-inner">
          <a href="#/weekly" className="wk-brand">
            <img
              src={import.meta.env.BASE_URL + 'shuttle-smashers-logo.jpg'}
              alt=""
            />
            <span>
              Shuttle Smashers <small>Badminton club</small>
            </span>
          </a>
          <div className="wk-actions">
            {admin ? <AccountMenu onSignOut={signOut}/> : user ? (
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
              Share
            </button>
          </div>
        </div>
        {admin && <div className="wk-bound"><WorkspaceNav /></div>}
      </div>
      <div className="wk-bound wk-main">
        <header className="wk-hero">
          <div>
            <p>
              <MapPin size={14} /> Stockholm, Sweden
            </p>
            <h1>
              Weekly badminton<span>.</span>
            </h1>
            <div className="wk-hero-meta">
              <span>
                <CalendarDays size={14} />
                {new Intl.DateTimeFormat('en-GB', {
                  month: 'long',
                  year: 'numeric',
                  timeZone: 'Europe/Stockholm',
                }).format(new Date())}
              </span>
              <span>
                <Clock3 size={14} /> Stockholm time
              </span>
            </div>
          </div>
        </header>
        <div className="wk-kpis">
          {[
            {
              label: 'Sessions',
              value: stats.total,
              icon: CalendarDays,
              detail:
                upcoming.filter(([, s]) => !s.cancelled).length + ' upcoming',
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
            <div key={k.label}>
              <span className="wk-kpi-title">
                <k.icon size={16} />
                {k.label}
              </span>
              <strong>{board.records ? k.value : '—'}</strong>
              <small>{board.records ? k.detail : 'Loading'}</small>
            </div>
          ))}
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
          <div className="wk-layout">
            <div className="wk-stack">
              <section className="wk-panel wk-schedule">
                <div className="wk-section-title">
                  <div>
                    <h2>Session schedule</h2>
                  </div>
                  {editable && (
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
                  )}
                </div>
                {editable && editing && (
                  <SessionEditor
                    key={editing.id}
                    initial={editing.session}
                    onClose={() => setEditing(null)}
                    onSave={async (s) => {
                      await board.saveSession(
                        editing.id,
                        s,
                        editing.session?.revision ?? 0,
                      );
                      setVenue('');
                      setRange(
                        ended(s) ? 'past' : 'upcoming',
                      );
                      setExpanded(editing.id);
                    }}
                  />
                )}
                <div className="wk-filters">
                  <div className="wk-segment">
                    {[
                      ['upcoming', 'Upcoming'],
                      ['past', 'Past'],
                      ...(editable && archived.length
                        ? [['archived', 'Archived']]
                        : []),
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        aria-pressed={range === key}
                        onClick={() => {
                          setRange(key);
                          setExpanded(null);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <select
                    aria-label="Filter by venue"
                    value={venue}
                    onChange={(e) => {
                      setVenue(e.target.value);
                      setExpanded(null);
                    }}
                  >
                    <option value="">All venues</option>
                    {scheduleVenues.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </div>
                <div className="wk-sessions">
                  {items.map(([id, s]) => (
                    <SessionRoster
                      key={id}
                      id={id}
                      session={s}
                      expanded={open === id}
                      statuses={statuses}
                      entranceCode={venueCodes[s.venue.trim().toLowerCase()]}
                      ownerId={editable ? user?.uid : undefined}
                      directory={stats.directory}
                      fee={book.ledger ? sessionFee(id, s, book.ledger) : undefined}
                      onConfirmPaid={editable && book.ledger ? name => confirmPaid(id, s, name) : undefined}
                      onToggle={() => setExpanded(open === id ? '' : id)}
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
                              document
                                .querySelector('.wk-schedule')
                                ?.scrollIntoView({ block: 'start' });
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
                  ))}
                  {!items.length && (
                    <p className="wk-empty">
                      {board.records
                        ? 'No sessions match this view.'
                        : 'Loading sessions…'}
                    </p>
                  )}
                </div>
                {editable && sorted.length > 0 && (
                  <div className="wk-repeat">
                    {repeat ? (
                      <>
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
                            }, 'Next week’s sessions created.')
                          }
                        >
                          Create sessions
                        </button>{' '}
                        <button
                          className="wk-mini"
                          onClick={() => setRepeat(null)}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        className="wk-mini"
                        onClick={() => {
                          setEditing(null);
                          setRepeat(nextWeekBookings(all));
                        }}
                      >
                        <Repeat2 size={14} />
                        Repeat latest week
                      </button>
                    )}
                  </div>
                )}
              </section>
            </div>
            <aside className="wk-stack">
              <Leaderboard activity={activity} includeUpcoming={includeUpcoming} onIncludeUpcoming={setIncludeUpcoming} />
              <SkillMix stats={stats} />
              {recent.length > 0 && (
                <section className="wk-panel">
                  <h2>Recent signups</h2>
                  <PagedList items={recent} label="recent signups" renderItem={(p) => (
                    <li className="wk-history" key={p.key}>
                      <strong>{p.name}</strong>
                      <span>
                        {p.s.venue} ·{' '}
                        {sessionDate(p.s, { day: 'numeric', month: 'short' })}
                      </span>
                    </li>
                  )}/>
                </section>
              )}
            </aside>
          </div>
        )}
        {currentTab === 'Players' && (
          <MemberDirectory
            stats={stats}
            members={board.members}
            onSave={editable ? board.saveMember : undefined}
          />
        )}
        {currentTab === 'Statistics' && (
          <Statistics activity={activity} stats={stats} sessions={counted} includeUpcoming={includeUpcoming} onIncludeUpcoming={setIncludeUpcoming} />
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
