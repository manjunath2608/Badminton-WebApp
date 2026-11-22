import { useState } from 'react';
import {
  ChevronDown,
  Clock3,
  Layers,
  Pencil,
  Plus,
  Users,
  X,
} from 'lucide-react';
import { changeRoster, playerKey, sessionDate } from './club';
import { playerNames, reviseSession, type Session } from './schedule';
import type { StatusMap } from './finance';

export function SessionRoster({
  id,
  session: s,
  statuses,
  expanded,
  onToggle,
  onEdit,
  onSave,
  onPayments,
  onArchive,
}: {
  id: string;
  session: Session;
  statuses: StatusMap | null;
  expanded: boolean;
  onToggle: () => void;
  onEdit?: () => void;
  onSave?: (s: Session) => Promise<void>;
  onPayments?: () => void;
  onArchive?: () => void;
}) {
  const [name, setName] = useState(''),
    [wait, setWait] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const names = playerNames(s.players),
    queue = playerNames(s.waitlist ?? '');
  const status = (name: string) =>
    statuses?.[id]?.[playerKey(name)] ??
    (statuses &&
    (!id.startsWith('sheet-') ||
      Object.values(s.signups ?? {}).some(
        (entry) => playerKey(entry.name) === playerKey(name),
      ))
      ? 'unpaid'
      : 'review');
  async function write(
    name: string,
    action: Parameters<typeof changeRoster>[2],
  ) {
    if (!onSave) return;
    setBusy(true);
    setError('');
    try {
      await onSave(reviseSession(changeRoster(s, name, action), s));
      setName('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update roster.');
    } finally {
      setBusy(false);
    }
  }
  function list(label: string, list: string[], color: string, waiting = false) {
    return (
      <div className={'wk-roster-col ' + color}>
        <h4>
          <i />
          {label} <span>{list.length}</span>
        </h4>
        {list.length ? (
          <ul>
            {list.map((n) => (
              <li key={n}>
                <span>{n}</span>
                {onSave && (
                  <div className="wk-actions">
                    {waiting && (
                      <button
                        disabled={busy}
                        className="wk-mini"
                        onClick={() => void write(n, 'promote')}
                      >
                        Promote
                      </button>
                    )}
                    <button
                      disabled={busy}
                      aria-label={'Remove ' + n}
                      title={'Remove ' + n}
                      onClick={() =>
                        void write(n, waiting ? 'unwait' : 'remove')
                      }
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <small>None</small>
        )}
      </div>
    );
  }
  const unpaid = names.filter((n) => status(n) === 'unpaid'),
    paid = names.filter((n) => status(n) === 'paid'),
    unknown = names.filter((n) => status(n) === 'review');
  return (
    <article className={'wk-session' + (expanded ? ' open' : '')}>
      <button
        className="wk-session-heading"
        onClick={onToggle}
        aria-expanded={expanded}
      >
        <span className="wk-date">
          <small>{sessionDate(s, { month: 'short' })}</small>
          <b>{s.startsAt.slice(8, 10)}</b>
        </span>
        <span className="wk-session-label">
          <strong>{s.venue}</strong>
          <span>
            {sessionDate(s, { weekday: 'short' })} · {s.startsAt.slice(11)} ·{' '}
            {s.duration}
          </span>
        </span>
        <span
          className={'wk-pill ' + (s.cancelled || s.archived ? 'muted' : '')}
        >
          <Users size={13} />
          {s.archived
            ? 'Archived'
            : s.cancelled
              ? 'Cancelled'
              : names.length + (s.capacity ? ' / ' + s.capacity : ' signed up')}
        </span>
        <ChevronDown size={16} className="wk-chevron" />
      </button>
      {expanded && (
        <div className="wk-session-body">
          <div className="wk-session-meta">
            <span>
              <Clock3 size={14} />
              {sessionDate(s, {
                weekday: 'long',
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}{' '}
              · {s.startsAt.slice(11)}
            </span>
            {s.courts && (
              <span>
                <Layers size={14} />
                Courts {s.courts}
              </span>
            )}
          </div>
          {!s.cancelled && (
            <>
              <div className="wk-roster-grid">
                {list('Confirmed · paid', paid, 'paid')}
                {list('Unpaid', unpaid, 'unpaid')}
                {unknown.length > 0 &&
                  list(
                    statuses ? 'Needs review' : 'Status unavailable',
                    unknown,
                    'unknown',
                  )}
              </div>
              {(queue.length > 0 || onSave) &&
                list('Waitlist', queue, 'waiting', true)}
            </>
          )}
          {s.notes && <p className="wk-note">{s.notes}</p>}
          {onSave && !s.cancelled && !s.archived && (
            <form
              className="wk-roster-form"
              onSubmit={(e) => {
                e.preventDefault();
                void write(name, wait ? 'wait' : 'add');
              }}
            >
              <input
                list="weekly-player-list"
                aria-label="Player to add"
                placeholder="Player name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <select
                aria-label="Roster or waitlist"
                value={wait ? 'wait' : 'roster'}
                onChange={(e) => setWait(e.target.value === 'wait')}
              >
                <option value="roster">Roster</option>
                <option value="wait">Waitlist</option>
              </select>
              <button className="wk-btn" disabled={busy}>
                <Plus size={14} />
                Add
              </button>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
          {onEdit && (
            <div className="wk-actions wk-management">
              <button className="wk-mini" onClick={onEdit}>
                <Pencil size={13} />
                Edit session
              </button>
              <button className="wk-mini" onClick={onPayments}>
                Payments
              </button>
              <button className="wk-mini" onClick={onArchive}>
                {s.archived ? 'Restore session' : 'Archive session'}
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
