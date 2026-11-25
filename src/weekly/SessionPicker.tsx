import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Check, ChevronDown, Search } from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { sessionDate } from './club';
import type { Session } from './schedule';

export function SessionPicker({
  sessions,
  value,
  onChange,
}: {
  sessions: [string, Session][];
  value: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) searchField.current?.focus();
  }, [open]);
  function label(s: Session) {
    return (
      sessionDate(s, { day: 'numeric', month: 'short', year: 'numeric' }) +
      ' · ' +
      s.startsAt.slice(11) +
      ' · ' +
      s.venue +
      (s.archived ? ' (archived)' : s.cancelled ? ' (cancelled)' : '')
    );
  }
  const selected = sessions.find(([id]) => value === id);
  const term = query.trim().toLocaleLowerCase('sv');
  const matches = sessions.filter(([, s]) =>
    (label(s) + ' ' + s.startsAt).toLocaleLowerCase('sv').includes(term),
  );
  return (
    <div className="wk-session-picker">
      <span>Session</span>
      <button
        className="wk-picker-trigger"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={!sessions.length}
        onClick={() => {
          setQuery('');
          setOpen(true);
        }}
      >
        <CalendarDays size={16} />
        <span>{selected ? label(selected[1]) : 'Choose a session'}</span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <Modal isOpen title="Choose a session" onClose={() => setOpen(false)}>
          <div className="wk wk-form-sheet">
            <label className="wk-search">
              <Search size={16} />
              <input
                ref={searchField}
                type="search"
                aria-label="Search sessions"
                placeholder="Search date or venue"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div className="wk-picker-options">
              {matches.map(([id, s]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={id === value}
                  onClick={() => {
                    onChange(id);
                    setOpen(false);
                  }}
                >
                  <span>{label(s)}</span>
                  {value === id && <Check size={15} />}
                </button>
              ))}
              {!matches.length && <p role="status">No matching sessions.</p>}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
