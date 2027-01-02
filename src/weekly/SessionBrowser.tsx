import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronRight, Search, Users } from 'lucide-react';
import { rosterNames, sessionDate } from './club';
import { money, rosterPaymentStatus, type Ledger, type StatusMap } from './finance';
import type { UnfinishedInfo } from './unfinished';
import { capacitySummary } from './sessionStatus';
import type { Session } from './schedule';
import { shortVenueLabel, venueKey } from './venues';

export function SessionBrowser({
  items,
  selected,
  onSelect,
  query,
  onQuery,
  loaded,
  pastPayments,
  unfinished,
}: {
  items: [string, Session][];
  selected?: string;
  onSelect: (id: string) => void;
  query: string;
  onQuery: (value: string) => void;
  loaded: boolean;
  pastPayments?: { statuses: StatusMap | null; payments?: Ledger['payments'] };
  unfinished?: Record<string, UnfinishedInfo>;
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = list.current;
    if (!strip || strip.scrollWidth <= strip.clientWidth) return;
    const active = strip
      .querySelector('button[aria-current]')
      ?.getBoundingClientRect();
    if (!active) return;
    const bounds = strip.getBoundingClientRect();
    if (active.left < bounds.left)
      strip.scrollLeft += active.left - bounds.left - 3;
    else if (active.right > bounds.right)
      strip.scrollLeft += active.right - bounds.right + 3;
  }, [selected]);
  return (
    <section className="wk-agenda" aria-label="Session browser">
      <header>
        <h3>
          <CalendarDays size={17} /> Sessions
        </h3>
        <span>{loaded ? items.length : '…'}</span>
        <button
          type="button"
          className="wk-search-toggle"
          aria-expanded={searchOpen}
          aria-label={
            searchOpen ? 'Close session search' : 'Open session search'
          }
          onClick={() => {
            if (searchOpen) onQuery('');
            setSearchOpen(!searchOpen);
            if (!searchOpen)
              requestAnimationFrame(() => field.current?.focus());
          }}
        >
          <Search size={16} />
        </button>
      </header>
      <label
        className={
          'wk-search wk-agenda-search' + (searchOpen || query ? ' visible' : '')
        }
      >
        <Search size={16} />
        <input
          ref={field}
          type="search"
          aria-label="Search sessions"
          placeholder="Find a date, venue or player"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
      </label>
      <div className="wk-agenda-list" ref={list}>
        {items.map(([id, s]) => {
          const summary = capacitySummary(s);
          const roster = rosterNames(s.players);
          const unpaid =
            pastPayments && !s.cancelled
              ? roster.filter(
                  (name) =>
                    rosterPaymentStatus(
                      id,
                      s,
                      name,
                      pastPayments.statuses,
                      pastPayments.payments?.[id],
                    ) === 'unpaid',
                ).length
              : 0;
          const info = unfinished?.[id];
          const badge = info ? (
            <>
              {info.unpaidCount > 0 && (
                <span className="wk-agenda-unpaid">
                  {info.unpaidCount} unpaid{info.owedOre ? ` · ${money(info.owedOre)}` : ''}
                </span>
              )}
              {info.shuttlesMissing && (
                <span className="wk-agenda-unpaid">Shuttles not added</span>
              )}
            </>
          ) : unpaid > 0 && (
            <span className="wk-agenda-unpaid">{unpaid} unpaid</span>
          );
          const status = s.archived
            ? 'Archived'
            : s.cancelled
              ? 'Cancelled'
              : summary.completed
                ? 'Completed'
                : summary.full
                  ? 'Full'
                  : '';
          const time = s.startsAt.slice(11, 16);
          const date = sessionDate(s, {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          });
          const key = venueKey(s.venue);
          const shortVenue = shortVenueLabel(s.venue);
          return (
            <button
              type="button"
              key={id}
              data-venue={key}
              aria-label={[
                date,
                s.venue,
                time,
                s.archived || s.cancelled
                  ? status
                  : (summary.completed ? 'Completed, ' : '') + summary.label,
                ...(info?.unpaidCount ? [info.unpaidCount + ' unpaid'] : unpaid ? [unpaid + ' unpaid'] : []),
                ...(info?.shuttlesMissing ? ['shuttles not added'] : []),
              ].join(', ')}
              aria-current={selected === id ? 'true' : undefined}
              onClick={() => onSelect(id)}
            >
              <span className="wk-phone-session" aria-hidden="true">
                <b>{shortVenue}</b>
                <span>
                  <strong>
                    {sessionDate(s, { day: 'numeric', month: 'short' })}
                  </strong>
                  <small>
                    {time}
                    {status && ' · ' + status}
                  </small>
                  {badge}
                </span>
              </span>
              <span className="wk-ticket">
                <small>{sessionDate(s, { month: 'short' })}</small>
                <b>{s.startsAt.slice(8, 10)}</b>
              </span>
              <span className="wk-agenda-label">
                <strong>{s.venue}</strong>
                <span>
                  {sessionDate(s, { weekday: 'short' })} ·{' '}
                  {s.startsAt.slice(11)} Stockholm
                </span>
                <small>
                  <Users size={12} />
                  {s.archived ? 'Archived' : s.cancelled ? 'Cancelled' : summary.compact}
                  {summary.completed && <span className="wk-status-badge completed">Completed</span>}
                  {badge}
                </small>
              </span>
              <ChevronRight className="wk-agenda-arrow" size={16} />
            </button>
          );
        })}
      </div>
    </section>
  );
}
