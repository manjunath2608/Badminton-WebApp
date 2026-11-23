import { useRef, useState } from 'react';
import { CalendarDays, ChevronRight, Search, Users } from 'lucide-react';
import { rosterNames, sessionDate } from './club';
import { sessionCapacity } from './courts';
import type { Session } from './schedule';

export function SessionBrowser({
  items,
  selected,
  onSelect,
  query,
  onQuery,
  loaded,
}: {
  items: [string, Session][];
  selected?: string;
  onSelect: (id: string) => void;
  query: string;
  onQuery: (value: string) => void;
  loaded: boolean;
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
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
      <div className="wk-agenda-list">
        {items.map(([id, s]) => {
          const places = sessionCapacity(s);
          const count = rosterNames(s.players).length;
          return (
            <button
              type="button"
              key={id}
              aria-current={selected === id ? 'true' : undefined}
              onClick={() => onSelect(id)}
            >
              <span className="wk-ticket">
                <small>{sessionDate(s, { month: 'short' })}</small>
                <b>{s.startsAt.slice(8, 10)}</b>
              </span>
              <span className="wk-agenda-label">
                <strong>{s.venue}</strong>
                <span>
                  {sessionDate(s, { weekday: 'short' })} ·{' '}
                  {s.startsAt.slice(11)}
                </span>
                <small>
                  <Users size={12} />
                  {s.archived
                    ? 'Archived'
                    : s.cancelled
                      ? 'Cancelled'
                      : count + (places ? ' / ' + places : ' signed up')}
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
