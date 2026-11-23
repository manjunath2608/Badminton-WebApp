import { useRef, useState, type PointerEvent } from 'react';
import {
  CalendarPlus,
  Copy,
  KeyRound,
  ChevronDown,
  Clock3,
  Layers,
  Pencil,
  Check,
  GripVertical,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  changeRoster,
  playerKey,
  sessionDate,
  rosterNames,
  sessionTimes,
  type Stats,
} from './club';
import { sessionCapacity } from './courts';
import { reviseSession, type Session } from './schedule';
import { buildIcs, downloadIcs, icsFileName } from '../utils/calendarInvite';
import { copyTextToClipboard } from '../utils/shareLinks';
import { PagedList } from './PagedList';
import { CourtLineup } from './CourtLineup';
import { PlayerPicker } from './PlayerPicker';
import { money, type StatusMap } from './finance';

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
  directory,
  ownerId,
  entranceCode,
  onConfirmPaid,
  fee,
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
  directory: Stats['directory'];
  entranceCode?: string;
  ownerId?: string;
  onConfirmPaid?: (name: string) => Promise<void>;
  fee?: number;
}) {
  const [picker, setPicker] = useState(false),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState(''),
    [over, setOver] = useState(false);
  const target = useRef<HTMLDivElement>(null);
  const confirming = useRef(false);
  const capacity = sessionCapacity(s);
  const names = rosterNames(s.players),
    queue = rosterNames(s.waitlist ?? '');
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
      setNotice(
        action === 'promote'
          ? name + ' moved to the roster.'
          : name + ' removed.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update roster.');
    } finally {
      setBusy(false);
    }
  }
  const canConfirm =
    !!onConfirmPaid &&
    fee !== undefined &&
    !!statuses &&
    !busy &&
    !s.cancelled &&
    !s.archived;
  function clearDrag() {
    setDragging('');
    setOver(false);
  }
  function insideTarget(e: PointerEvent) {
    const box = target.current?.getBoundingClientRect();
    return (
      !!box &&
      e.clientX >= box.left &&
      e.clientX <= box.right &&
      e.clientY >= box.top &&
      e.clientY <= box.bottom
    );
  }
  async function confirm(name: string) {
    clearDrag();
    if (
      !canConfirm ||
      !onConfirmPaid ||
      confirming.current ||
      !names.includes(name) ||
      status(name) !== 'unpaid'
    )
      return;
    confirming.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await onConfirmPaid(name);
      setNotice(
        name +
          ' confirmed as paid' +
          (fee === undefined ? '' : ' · ' + money(fee)) +
          '.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not confirm payment.');
    } finally {
      confirming.current = false;
      setBusy(false);
    }
  }
  function addToCalendar() {
    const times = sessionTimes(s);
    if (!times) return;
    const title = 'Weekly badminton · ' + s.venue;
    const invite = buildIcs({
      uid: 'weekly-' + id,
      title,
      startsAt: times.start,
      endsAt: new Date(times.end).toISOString(),
      location: s.venue,
      description: s.courts ? 'Courts ' + s.courts : undefined,
    });
    if (invite)
      downloadIcs(icsFileName(s.startsAt.slice(0, 10) + ' ' + title), invite);
  }
  function list(label: string, list: string[], color: string, waiting = false) {
    return (
      <div
        ref={color === 'paid' ? target : undefined}
        className={
          'wk-roster-col ' +
          color +
          (color === 'paid' && dragging ? ' drop-ready' : '') +
          (color === 'paid' && over ? ' drop-over' : '')
        }
        onDragOver={(e) => {
          if (color === 'paid' && dragging && canConfirm) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setOver(true);
          }
        }}
        onDragLeave={(e) => {
          if (
            color === 'paid' &&
            !e.currentTarget.contains(
              e.relatedTarget instanceof Node ? e.relatedTarget : null,
            )
          )
            setOver(false);
        }}
        onDrop={(e) => {
          if (color === 'paid' && dragging) {
            e.preventDefault();
            if (
              e.dataTransfer.getData('application/x-weekly-player') === dragging
            )
              void confirm(dragging);
            else clearDrag();
          }
        }}
      >
        <h4>
          <i />
          {label} <span>{list.length}</span>
        </h4>
        {list.length ? (
          <PagedList
            items={list}
            label={label + ' players'}
            renderItem={(n) => (
              <li
                key={n}
                draggable={color === 'unpaid' && canConfirm}
                onDragStart={(e) => {
                  if (color !== 'unpaid' || !canConfirm) return;
                  e.dataTransfer.setData('application/x-weekly-player', n);
                  e.dataTransfer.effectAllowed = 'move';
                  setDragging(n);
                }}
                onDragEnd={clearDrag}
              >
                {color === 'unpaid' && canConfirm && (
                  <span
                    aria-hidden="true"
                    className="wk-drag-grip"
                    onPointerDown={(e) => {
                      if (e.pointerType === 'mouse') return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragging(n);
                    }}
                    onPointerMove={(e) => {
                      if (e.currentTarget.hasPointerCapture(e.pointerId))
                        setOver(insideTarget(e));
                    }}
                    onPointerUp={(e) => {
                      if (!e.currentTarget.hasPointerCapture(e.pointerId))
                        return;
                      if (insideTarget(e)) void confirm(n);
                      else clearDrag();
                    }}
                    onPointerCancel={clearDrag}
                  >
                    <GripVertical size={15} />
                  </span>
                )}
                <span className="wk-roster-name">{n}</span>
                {onSave && (
                  <div className="wk-actions">
                    {color === 'unpaid' &&
                      onConfirmPaid &&
                      !s.cancelled &&
                      !s.archived && (
                        <button
                          className="wk-confirm"
                          disabled={!canConfirm}
                          aria-label={'Confirm ' + n + ' as paid'}
                          title={
                            'Confirm direct payment' +
                            (fee === undefined ? '' : ' · ' + money(fee))
                          }
                          onClick={() => void confirm(n)}
                        >
                          <Check size={17} strokeWidth={3} />
                        </button>
                      )}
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
            )}
          />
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
              : names.length + (capacity ? ' / ' + capacity : ' signed up')}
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
            {!s.cancelled && !s.archived && (
              <button className="wk-mini" onClick={addToCalendar}>
                <CalendarPlus size={15} /> Add to calendar
              </button>
            )}
          </div>
          {entranceCode && !s.cancelled && (
            <div className="wk-venue-access">
              <KeyRound size={17} aria-hidden="true" />
              <span>
                Entrance code <strong>{entranceCode}</strong>
              </span>
              <button
                className="wk-mini"
                aria-label={'Copy ' + s.venue + ' entrance code'}
                onClick={async () => {
                  const result = await copyTextToClipboard(entranceCode);
                  setNotice(
                    result === 'copied'
                      ? 'Entrance code copied.'
                      : 'Select the entrance code to copy it.',
                  );
                }}
              >
                <Copy size={14} /> Copy
              </button>
            </div>
          )}
          {onSave &&
            !s.cancelled &&
            !s.archived &&
            (picker ? (
              <PlayerPicker
                session={s}
                directory={directory}
                onSave={onSave}
                onClose={() => setPicker(false)}
                onAdded={setNotice}
              />
            ) : (
              <button
                className="wk-btn wk-add-roster"
                onClick={() => {
                  setPicker(true);
                  setError('');
                  setNotice('');
                }}
              >
                <UserPlus size={16} /> Add players
              </button>
            ))}
          {onSave && ownerId && !s.cancelled && !s.archived && (
            <CourtLineup
              id={id}
              session={s}
              ownerId={ownerId}
              directory={directory}
            />
          )}
          {notice && (
            <p className="wk-roster-notice" role="status">
              {notice}
            </p>
          )}
          {onConfirmPaid &&
            unpaid.length > 0 &&
            !s.cancelled &&
            !s.archived && (
              <p className="wk-roster-help">
                {fee === undefined
                  ? 'Set the session fee in Payments to confirm a player.'
                  : 'Drag an unpaid player to Confirmed or tap ✓ to record a direct payment of ' +
                    money(fee) +
                    '.'}
              </p>
            )}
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
