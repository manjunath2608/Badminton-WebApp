import { Fragment, useState, type ReactNode } from 'react';
import {
  CalendarDays,
  ChevronDown,
  History,
  MapPin,
  Search,
  Users,
  X,
} from 'lucide-react';
import { rosterNames, sessionDate } from './club';
import { sessionCapacity } from './courts';
import {
  emptyPastFilter,
  filterPastSessions,
  monthLabel,
  pastMonthOptions,
  pastVenueOptions,
  sessionMonth,
  type PastSessionFilter,
} from './pastSessions';
import type { Session } from './schedule';
import { venueKey } from './venues';

const pageSize = 12;

/**
 * Past weekly sessions, shown to everyone with the group link below the
 * upcoming schedule. Cards carry only what the public schedule already
 * shows; opening one renders the same roster detail as an upcoming
 * session, with the same public visibility rules.
 */
export function PastSessions({
  items,
  renderDetail,
}: {
  items: [string, Session][];
  renderDetail?: (id: string, session: Session) => ReactNode;
}) {
  const [filter, setFilter] = useState<PastSessionFilter>(emptyPastFilter);
  const [visible, setVisible] = useState(pageSize);
  const [expanded, setExpanded] = useState<string | null>(null);
  const months = pastMonthOptions(items);
  const venues = pastVenueOptions(items);
  const filtered = filterPastSessions(items, filter);
  const shown = filtered.slice(0, visible);
  const filtering = filter.month !== '' || filter.venue !== '' || filter.query.trim() !== '';

  function update(patch: Partial<PastSessionFilter>) {
    setFilter((current) => ({ ...current, ...patch }));
    setVisible(pageSize);
  }

  function clear() {
    setFilter(emptyPastFilter);
    setVisible(pageSize);
  }

  return (
    <section className="wk-past" aria-labelledby="wk-past-heading">
      <header className="wk-past-head">
        <h3 id="wk-past-heading">
          <History size={17} aria-hidden="true" /> Past sessions
        </h3>
        <span role="status">
          {filtering
            ? filtered.length + ' of ' + items.length + ' sessions'
            : items.length + (items.length === 1 ? ' session' : ' sessions')}
        </span>
      </header>
      {items.length > 0 && (
        <div className="wk-past-filters" role="group" aria-label="Past session filters">
          <label>
            <CalendarDays size={16} aria-hidden="true" />
            <select
              aria-label="Filter past sessions by month"
              value={filter.month}
              onChange={(e) => update({ month: e.target.value })}
            >
              <option value="">All months ({items.length})</option>
              {months.map((month) => (
                <option key={month.value} value={month.value}>
                  {month.label} ({month.count})
                </option>
              ))}
            </select>
          </label>
          <label>
            <MapPin size={16} aria-hidden="true" />
            <select
              aria-label="Filter past sessions by venue"
              value={filter.venue}
              onChange={(e) => update({ venue: e.target.value })}
            >
              <option value="">All venues</option>
              {venues.map((venue) => (
                <option key={venue} value={venue}>
                  {venue}
                </option>
              ))}
            </select>
          </label>
          <label className="wk-search wk-past-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search past sessions"
              placeholder="Find a player, date or venue"
              value={filter.query}
              onChange={(e) => update({ query: e.target.value })}
            />
          </label>
          {filtering && filtered.length > 0 && (
            <button
              type="button"
              className="wk-mini"
              onClick={clear}
            >
              <X size={14} aria-hidden="true" /> Clear filters
            </button>
          )}
        </div>
      )}
      {items.length === 0 ? (
        <p className="wk-past-empty">No past sessions yet.</p>
      ) : filtered.length === 0 ? (
        <div className="wk-past-empty" role="status">
          <p>No past sessions match these filters.</p>
          <button
            type="button"
            className="wk-mini"
            onClick={clear}
          >
            Clear filters
          </button>
        </div>
      ) : (
        <>
          <ul className="wk-past-list">
            {shown.map(([id, session], index) => {
              const month = sessionMonth(session);
              const newMonth =
                index === 0 || sessionMonth(shown[index - 1][1]) !== month;
              const places = sessionCapacity(session);
              const count = rosterNames(session.players).length;
              const open = expanded === id;
              return (
                <Fragment key={id}>
                  {newMonth && (
                    <li className="wk-past-month" aria-hidden="true">
                      {monthLabel(month)}
                    </li>
                  )}
                  <li className="wk-past-item">
                    <button
                      type="button"
                      className="wk-past-card"
                      data-venue={venueKey(session.venue)}
                      aria-expanded={open}
                      aria-label={[
                        sessionDate(session, {
                          weekday: 'long',
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                        }),
                        session.venue,
                        session.startsAt.slice(11, 16),
                        session.cancelled
                          ? 'Cancelled'
                          : count +
                            (places ? ' of ' + places + ' places' : ' signed up'),
                      ].join(', ')}
                      onClick={() => setExpanded(open ? null : id)}
                    >
                      <span className="wk-ticket" aria-hidden="true">
                        <small>{sessionDate(session, { month: 'short' })}</small>
                        <b>{session.startsAt.slice(8, 10)}</b>
                      </span>
                      <span className="wk-agenda-label">
                        <strong>{session.venue}</strong>
                        <span>
                          {sessionDate(session, {
                            weekday: 'short',
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}{' '}
                          · {session.startsAt.slice(11, 16)} Stockholm
                        </span>
                        <small>
                          <Users size={12} aria-hidden="true" />
                          {session.cancelled
                            ? 'Cancelled'
                            : count + (places ? ' / ' + places : ' signed up')}
                        </small>
                      </span>
                      <ChevronDown
                        className={'wk-past-chevron' + (open ? ' is-open' : '')}
                        size={16}
                        aria-hidden="true"
                      />
                    </button>
                    {open && renderDetail && (
                      <div className="wk-past-detail">
                        {renderDetail(id, session)}
                      </div>
                    )}
                  </li>
                </Fragment>
              );
            })}
          </ul>
          {filtered.length > shown.length && (
            <button
              type="button"
              className="wk-mini wk-past-more"
              onClick={() => setVisible((value) => value + pageSize)}
            >
              Show more past sessions ({filtered.length - shown.length} more)
            </button>
          )}
        </>
      )}
    </section>
  );
}
