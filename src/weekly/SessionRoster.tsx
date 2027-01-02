import { instantToStockholmLocal, stockholmLocalToInstant } from '../utils/stockholmTime';
import { cancellationLabels, type CancellationReason } from './cancellations';
import { useRef, useState, type PointerEvent } from 'react';
import {
  Copy,
  CalendarDays,
  Clock3,
  Layers,
  Pencil,
  Check,
  GripVertical,
  UserPlus,
  Users,
  UserMinus,
  KeyRound,
} from 'lucide-react';
import {
  changeRoster,
  tiers,
  type Members,
  playerKey,
  sessionDate,
  rosterNames,
  type Stats,
} from './club';
import { maxExtraPlayers, playersPerCourt, sessionCapacity } from './courts';
import { reviseSession, type Session } from './schedule';
import { isKnownVenue, venueKey as toVenueKey } from './venues';
import { ShuttleButton } from './ShuttleButton';
import type { ShuttleLog } from './useShuttleLog';
import { CourtSVG } from '../assets/CourtSVG';
import { WeeklyCalendarButton } from './WeeklyCalendarButton';
import { capacitySummary } from './sessionStatus';
import { copyTextToClipboard } from '../utils/shareLinks';
import { useIsAtLeast } from '../components/layout/breakpoints';
import { ScrollableList } from './ScrollableList';
import { CourtLineup } from './CourtLineup';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerPicker } from './PlayerPicker';
import { Button } from '../components/common/Button';
import { Modal } from '../components/common/Modal';
import { waitlistPromotionCandidate } from './waitlistPromotion';
import {
  removalCredit,
  type RemovalChoice,
  type RemovalRequest,
} from './rosterRemoval';
import {
  money,
  rosterPaymentStatus,
  type Payment,
  type StatusMap,
} from './finance';

type Addition = {
  players: string[];
  action: 'add' | 'wait' | 'promote';
};

function RosterLevel({ code }: { code?: string }) {
  const tier = tiers.find((item) => item.code === code);
  return (
    <span
      className={'wk-level tone-' + (tier?.tone ?? 5)}
      title={tier?.name ?? 'No level assigned'}
    >
      <span className="sr-only">Skill level: </span>
      {tier?.code ?? 'Unassigned'}
    </span>
  );
}

export function SessionRoster({
  id,
  session: s,
  statuses,
  showStatuses = true,
  showLevels = true,
  allowCancellation = true,
  onEdit,
  onSave,
  onPayments,
  onArchive,
  directory,
  members,
  ownerId,
  venueCodes = {},
  otherSessions = [],
  removalPayments,
  onRemovePlayer,
  onConfirmPayment,
  fee,
  shuttles,
}: {
  id: string;
  session: Session;
  statuses: StatusMap | null;
  showStatuses?: boolean;
  showLevels?: boolean;
  allowCancellation?: boolean;
  onEdit?: () => void;
  onSave?: (s: Session) => Promise<void>;
  onPayments?: () => void;
  onArchive?: () => void;
  directory: Stats['directory'];
  members: Members;
  venueCodes?: Record<string, string>;
  otherSessions?: [string, Session][];
  ownerId?: string;
  removalPayments?: Record<string, Payment> | null;
  onRemovePlayer?: (
    request: RemovalRequest,
    choice: RemovalChoice,
  ) => Promise<void>;
  onConfirmPayment?: (name: string) => Promise<void>;
  fee?: number;
  shuttles?: ShuttleLog;
}) {
  const [picker, setPicker] = useState(false),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState(''),
    [over, setOver] = useState(false);
  const target = useRef<HTMLDivElement>(null);
  const wide = useIsAtLeast(761);
  const [chosenGroup, setChosenGroup] = useState<string | null>(null);
  const confirming = useRef(false);
  const venueKey = toVenueKey(s.venue);
  const entranceCode = venueCodes[venueKey];
  const capacity = sessionCapacity(s);
  const summary = capacitySummary(s);
  const names = rosterNames(s.players),
    queue = rosterNames(s.waitlist ?? '');
  const [removal, setRemoval] = useState<RemovalRequest | null>(null);
  const [promotePrompt, setPromotePrompt] = useState<string | null>(null);
  const [reason, setReason] = useState<CancellationReason | null>(null);
  const [earlier, setEarlier] = useState('');
  const status = (name: string) =>
    rosterPaymentStatus(id, s, name, statuses, removalPayments);
  const [override, setOverride] = useState<(Addition & {
    revision: number;
    total: number;
    capacity: number;
  }) | null>(null);
  const stale = !!override && override.revision !== s.revision;
  const atLimit = !!capacity && names.length >= capacity + maxExtraPlayers;
  async function addPlayers(request: Addition, overrideCapacity = false) {
    if (!onSave || busy || confirming.current || (overrideCapacity && stale)) return;
    const { players, action } = request;
    const total = names.length + players.length;
    setError('');
    setNotice('');
    if (action !== 'wait' && capacity && total > capacity) {
      if (total > capacity + maxExtraPlayers) {
        setError('Both extra places are taken. Use the waitlist or book another court.');
        return;
      }
      if (!overrideCapacity) {
        setOverride({ ...request, total, capacity, revision: s.revision });
        return;
      }
    }
    confirming.current = true;
    setBusy(true);
    try {
      const updated = players.reduce(
        (current, name) => changeRoster(current, name, action, { overrideCapacity }),
        s,
      );
      await onSave(reviseSession(updated, s));
      if (action !== 'promote') setPicker(false);
      if (action === 'promote') {
        // Another spot may still be open (multiple dropouts): offer the
        // next waitlisted player too.
        const next = waitlistPromotionCandidate(
          updated,
          rosterNames(updated.players),
        );
        if (next) setPromotePrompt(next);
      }
      setNotice(
        action === 'promote'
          ? players[0] + ' moved to the roster. Let them know they have a spot.'
          : players.length + (players.length === 1 ? ' player' : ' players') +
            ' added to the ' + (action === 'wait' ? 'waitlist.' : 'roster.'),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update roster.');
    } finally {
      setOverride(null);
      confirming.current = false;
      setBusy(false);
    }
  }
  async function settle(request: RemovalRequest, choice: RemovalChoice) {
    if (
      confirming.current ||
      (!onRemovePlayer && (!onSave || choice !== 'unpaid'))
    )
      return;
    confirming.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (!request.waiting) {
        if (!reason) throw Error('Choose who cancelled the booking.');
        const instant = earlier && stockholmLocalToInstant(earlier);
        if (earlier && (!instant || instantToStockholmLocal(instant) !== earlier || Date.parse(instant) > Date.now())) {
          throw Error('Choose a valid cancellation time in the past (Stockholm time).');
        }
        request = { ...request, cancellation: { reason, ...(instant && { reportedAt: Date.parse(instant) }) } };
      }
      if (onRemovePlayer) await onRemovePlayer(request, choice);
      else if (onSave) {
        const { session, name, waiting } = request;
        await onSave(
          reviseSession(
            changeRoster(session, name, waiting ? 'unwait' : 'remove'),
            session,
          ),
        );
      }
      setRemoval(null);
      setNotice(
        request.name +
          ' removed.' +
          (choice === 'swish'
            ? ' Manual Swish refund recorded.'
            : choice === 'prepaid'
              ? ' ' + money(removalCredit) + ' added to prepaid.'
              : ''),
      );
      if (!request.waiting && onSave) {
        const remaining = names.filter(
          (n) => playerKey(n) !== playerKey(request.name),
        );
        const candidate = waitlistPromotionCandidate(s, remaining);
        if (candidate) setPromotePrompt(candidate);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not confirm removal. Check the roster before retrying.',
      );
    } finally {
      confirming.current = false;
      setBusy(false);
    }
  }
  function remove(name: string, waiting: boolean) {
    if (onRemovePlayer && !removalPayments) return;
    const playerStatus = status(name);
    const payment = removalPayments?.[playerKey(name)];
    if (
      playerStatus === 'paid' &&
      (!onRemovePlayer || payment?.status !== 'paid')
    )
      return;
    const request = {
      session: s,
      name,
      waiting,
      payment,
      refundAmount: payment?.amount ?? fee ?? removalCredit,
    };
    if (!waiting || playerStatus === 'paid') {
      setReason(null);
      setEarlier('');
      setError('');
      setRemoval(request);
    } else void settle(request, 'unpaid');
  }
  const canEditPayment =
    !!onConfirmPayment && !!statuses && !busy && !s.cancelled && !s.archived;
  const canConfirm = canEditPayment && fee !== undefined;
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
  async function confirmPayment(name: string) {
    clearDrag();
    if (
      !canConfirm ||
      !onConfirmPayment ||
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
      await onConfirmPayment(name);
      setNotice(name + ' confirmed as paid · ' + money(fee) + '.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update payment.');
    } finally {
      confirming.current = false;
      setBusy(false);
    }
  }
  function list(label: string, list: string[], color: string, waiting = false) {
    const booking = color === 'paid' || color === 'unpaid';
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
              void confirmPayment(dragging);
            else clearDrag();
          }
        }}
      >
        <h4>
          <i />
          {label} <span>{list.length}</span>
        </h4>
        {waiting && onSave && atLimit && list.length > 0 && (
          <p className="wk-roster-help">Both extra places are taken. A spot must open before you can promote someone.</p>
        )}
        {list.length ? (
          <ScrollableList
            items={list}
            label={label + ' players'}
            renderItem={(n) => (
              <li
                key={n}
                draggable={color === 'unpaid' && wide && canConfirm}
                onDragStart={(e) => {
                  if (color !== 'unpaid' || !canConfirm) return;
                  e.dataTransfer.setData('application/x-weekly-player', n);
                  e.dataTransfer.effectAllowed = 'move';
                  setDragging(n);
                }}
                onDragEnd={clearDrag}
              >
                {color === 'unpaid' && wide && canConfirm && (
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
                      if (insideTarget(e)) void confirmPayment(n);
                      else clearDrag();
                    }}
                    onPointerCancel={clearDrag}
                  >
                    <GripVertical size={15} />
                  </span>
                )}
                {!onSave && <PlayerAvatar name={n} tone={color === 'paid' ? 0 : color === 'unpaid' ? 2 : 5} />}
                <span className="wk-roster-name">
                  <span>{n}</span>
                  {showLevels && <RosterLevel code={members[playerKey(n)]?.tier} />}
                </span>
                {onSave && (
                  <div className="wk-actions">
                    {color === 'unpaid' &&
                      onConfirmPayment &&
                      !s.cancelled &&
                      !s.archived && (
                        <button
                          type="button"
                          className="wk-set-paid"
                          disabled={!canConfirm}
                          aria-label={'Pay for ' + n}
                          onClick={() => void confirmPayment(n)}
                        >
                          <Check size={15} /> Pay
                        </button>
                      )}
                    {waiting && (
                      <button
                        disabled={busy || atLimit || s.cancelled || s.archived}
                        className="wk-mini"
                        onClick={() => void addPlayers({ players: [n], action: 'promote' })}
                      >
                        Promote
                      </button>
                    )}
                    {allowCancellation && <button
                      type="button"
                      className={
                        booking ? 'wk-cancel-player' : 'wk-remove-player'
                      }
                      disabled={
                        busy ||
                        (onRemovePlayer
                          ? !removalPayments ||
                            (status(n) === 'paid' &&
                              removalPayments[playerKey(n)]?.status !== 'paid')
                          : status(n) === 'paid')
                      }
                      aria-label={
                        (booking ? 'Cancel booking for ' : 'Remove ') + n
                      }
                      title={booking ? undefined : 'Remove ' + n}
                      onClick={() => remove(n, waiting)}
                    >
                      {booking ? (
                        'Cancel'
                      ) : (
                        <>
                          <UserMinus size={20} aria-hidden="true" />
                          <span>Remove</span>
                        </>
                      )}
                    </button>}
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
  const groups = [
    ...(showStatuses ? [
      { id: 'paid', label: 'Confirmed · paid', short: 'Paid', players: paid },
      { id: 'unpaid', label: 'Unpaid', short: 'Unpaid', players: unpaid },
      ...(unknown.length
        ? [
            {
              id: 'unknown',
              label: statuses ? 'Needs review' : 'Status unavailable',
              short: statuses ? 'Review' : 'Unverified',
              players: unknown,
            },
          ]
        : []),
    ] : [{ id: 'roster', label: 'Signed up', short: 'Players', players: names }]),
    ...(queue.length || onSave
      ? [
          {
            id: 'waiting',
            label: 'Waitlist',
            short: 'Waitlist',
            players: queue,
          },
        ]
      : []),
  ];
  const populatedGroups = groups.filter(group => group.players.length);
  const desktopGroups = onSave || !populatedGroups.length ? groups : populatedGroups;
  const currentGroup =
    groups.find((group) => group.id === chosenGroup) ??
    (onSave && unpaid.length
      ? groups[1]
      : (groups.find((group) => group.players.length) ?? groups[0]));
  const utilities = (
    <div className="wk-fixture-utilities">
      {!s.cancelled && !s.archived && !summary.completed && (
        <WeeklyCalendarButton id={id} session={s} wide={wide} />
      )}
      {entranceCode && !s.cancelled && (
        <button
          type="button"
          className="wk-door-code"
          title="Copy entrance code"
          aria-label={'Copy ' + s.venue + ' entrance code ' + entranceCode}
          onClick={async () => {
            const result = await copyTextToClipboard(entranceCode);
            setNotice(
              result === 'copied'
                ? 'Entrance code copied.'
                : 'Select the entrance code to copy it.',
            );
          }}
        >
          <KeyRound size={15} aria-hidden="true" />
          {wide && <span>Door code</span>}
          <strong>{entranceCode}</strong>
          <Copy size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
  const rosterTitle = !s.cancelled && (
    <div className="wk-roster-title">
      <h3>Player roster</h3>
      {onConfirmPayment && fee !== undefined && (
        <small title="Direct payment per player">{money(fee)} / player</small>
      )}
    </div>
  );
  return (
    <article className="wk-fixture" aria-label={s.venue + ' session'}>
      <header className="wk-fixture-head" data-venue={venueKey}>
        {isKnownVenue(s.venue) && (
          <span className="wk-court-art" aria-hidden="true"><CourtSVG /></span>
        )}
        <div className="wk-fixture-date">
          <CalendarDays size={15} />
          {sessionDate(s, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </div>
        <h2>{s.venue}</h2>
        <div className="wk-fixture-facts">
          <span title="Stockholm time">
            <Clock3 size={16} />
            {s.startsAt.slice(11)} Stockholm · {s.duration}
          </span>
          {s.courts && (
            <span>
              <Layers size={16} />
              Courts {s.courts}
            </span>
          )}
          <span>
            <Users size={16} />
            {s.archived
              ? 'Archived'
              : s.cancelled
                ? 'Cancelled'
                : summary.label}
            {!s.archived && !s.cancelled && summary.completed && (
              <span className="wk-status-badge completed">Completed</span>
            )}
            {!s.archived && !s.cancelled && !summary.completed && summary.full && (
              <span className="wk-status-badge full">Full</span>
            )}
          </span>
        </div>
        {!wide && utilities}
      </header>
      <div className="wk-session-body">
        <div className="wk-detail-tools">
          {(!wide || !onSave) && rosterTitle}
          {wide && utilities}
          {onSave &&
            !s.cancelled &&
            !s.archived &&
            (picker ? (
              <PlayerPicker
                session={s}
                directory={directory}
                busy={busy}
                onAdd={(players, action) => void addPlayers({ players, action })}
                onClose={() => setPicker(false)}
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
              venueCodes={venueCodes}
              otherSessions={otherSessions}
              directory={directory}
            />
          )}
        </div>
        {override && onSave && (
          <Modal
            isOpen
            size="sm"
            title="Exceed court capacity?"
            onClose={() => { if (!busy) setOverride(null); }}
            footer={
              <div className="wk-session-actions">
                <Button type="button" variant="secondary" disabled={busy} onClick={() => setOverride(null)}>
                  {stale && !busy ? 'Review roster' : 'Go back'}
                </Button>
                <Button
                  type="button"
                  loading={busy}
                  disabled={stale}
                  onClick={() => void addPlayers(override, true)}
                >
                  Add anyway
                </Button>
              </div>
            }
          >
            {stale && !busy ? (
              <p role="alert">The session changed. Review the latest roster before adding players.</p>
            ) : (
              <div className="space-y-3 text-sm leading-6 text-slate-700 dark:text-slate-200">
                <p className="rounded-xl bg-amber-50 px-4 py-3 font-semibold text-amber-950">
                  {override.total} players · {override.total - override.capacity} over the usual {override.capacity}
                </p>
                <p className="break-words">
                  Adding <strong>{override.players.join(', ')}</strong> at {s.venue} will
                  exceed {playersPerCourt} players per court. You can add up to {maxExtraPlayers} extra
                  players across the whole session.
                </p>
              </div>
            )}
          </Modal>
        )}
        {error && !removal && <p role="alert">{error}</p>}
        {notice && (
          <p className="wk-roster-notice" role="status">
            {notice}
          </p>
        )}
        {onConfirmPayment &&
          fee === undefined &&
          unpaid.length > 0 &&
          !s.cancelled &&
          !s.archived && (
            <p className="wk-roster-help">
              Set the session fee in Payments to confirm a player.
            </p>
          )}
        {!s.cancelled && (
          <>
            {wide && onSave && rosterTitle}
            {!wide && (
              <div
                className="wk-roster-filters"
                role="group"
                aria-label="Roster groups"
              >
                {groups.map((group) => (
                  <button
                    key={group.id}
                    type="button"
                    aria-pressed={group.id === currentGroup.id}
                    onClick={() => setChosenGroup(group.id)}
                  >
                    {group.short} <b>{group.players.length}</b>
                  </button>
                ))}
              </div>
            )}
            <div className="wk-roster-grid">
              {(wide ? desktopGroups : [currentGroup]).map((group) => (
                <div key={group.id} className={'wk-roster-section ' + group.id}>
                  {list(
                    group.label,
                    group.players,
                    group.id,
                    group.id === 'waiting',
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        {s.notes && <p className="wk-note">{s.notes}</p>}
        {promotePrompt && onSave && (
          <Modal
            isOpen
            size="sm"
            title="A spot opened up"
            onClose={() => { if (!busy) setPromotePrompt(null); }}
            footer={
              <div className="wk-session-actions">
                <Button type="button" variant="secondary" disabled={busy} onClick={() => setPromotePrompt(null)}>
                  Not now
                </Button>
                <Button
                  type="button"
                  loading={busy}
                  onClick={() => {
                    const candidate = promotePrompt;
                    setPromotePrompt(null);
                    void addPlayers({ players: [candidate], action: 'promote' });
                  }}
                >
                  Promote {promotePrompt}
                </Button>
              </div>
            }
          >
            <p className="text-sm leading-6 text-slate-700 dark:text-slate-200">
              <strong>{promotePrompt}</strong> is next on the waitlist for {s.venue} on{' '}
              {sessionDate(s, { day: 'numeric', month: 'short' })}. Promote them into the
              freed spot?
            </p>
          </Modal>
        )}
        {removal && (
          <Modal
            isOpen
            title={'Cancel ' + removal.name + '’s booking?'}
            onClose={() => {
              if (!busy) {
                setRemoval(null);
                setError('');
              }
            }}
          >
            <div className="wk wk-form-sheet wk-removal">
              <p>
                {removal.name} is booked at {removal.session.venue} on{' '}
                {sessionDate(removal.session, {
                  day: 'numeric',
                  month: 'short',
                })}
                {removal.payment?.status === 'paid'
                  ? '. Choose how to settle the payment to cancel this booking.'
                  : '. Cancelling releases their place. There is no payment to refund.'}
              </p>
              {!removal.waiting && <>
                <fieldset className="wk-cancel-reasons">
                  <legend>Who cancelled?</legend>
                  {(['player', 'admin'] as const).map(value => (
                    <label key={value}><input type="radio" name="wk-cancel-reason" checked={reason === value} onChange={() => setReason(value)} />{cancellationLabels[value]}</label>
                  ))}
                </fieldset>
                <details className="wk-notice-time"><summary>Record an earlier cancellation time</summary>
                  <label>Cancelled at (Stockholm time)<input type="datetime-local" value={earlier} max={instantToStockholmLocal(new Date().toISOString())} onChange={e => setEarlier(e.target.value)} /></label>
                  <small>Leave blank to use the time you save.</small>
                </details>
              </>}
              {removal.payment?.status === 'paid' ? (
                <>
                  <button
                    type="button"
                    disabled={busy || (!removal.waiting && !reason)}
                    className="wk-removal-option"
                    aria-label="Refund"
                    aria-describedby="wk-refund-description"
                    onClick={() => void settle(removal, 'swish')}
                  >
                    <strong>Refund</strong>
                    <span id="wk-refund-description">
                      Record {money(removal.refundAmount)} you already sent back
                      via Swish.
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || (!removal.waiting && !reason)}
                    className="wk-removal-option"
                    aria-label="Add to prepaid"
                    aria-describedby="wk-credit-description"
                    onClick={() => void settle(removal, 'prepaid')}
                  >
                    <strong>Add to prepaid</strong>
                    <span id="wk-credit-description">
                      Return {money(removalCredit)} to {removal.name}’s prepaid
                      balance.
                    </span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="wk-btn"
                  disabled={busy || (!removal.waiting && !reason)}
                  onClick={() => void settle(removal, 'unpaid')}
                >
                  Cancel booking
                </button>
              )}
              {error && <p role="alert">{error}</p>}
              {busy && <p role="status">Cancelling booking…</p>}
              <button
                type="button"
                className="wk-btn secondary"
                disabled={busy}
                onClick={() => {
                  setRemoval(null);
                  setError('');
                }}
              >
                Keep booking
              </button>
            </div>
          </Modal>
        )}
        {(onEdit || onPayments || (shuttles && !s.cancelled)) && (
          <div className="wk-actions wk-management">
            {onEdit && <button className="wk-mini" onClick={onEdit}>
              <Pencil size={13} />
              Edit session
            </button>}
            {onPayments && <button className="wk-mini" onClick={onPayments}>
              Payments
            </button>}
            {shuttles && !s.cancelled && (
              <ShuttleButton id={id} session={s} log={shuttles} />
            )}
            {onEdit && <>
              <button className="wk-mini" onClick={onArchive} aria-describedby="wk-archive-retention">
                {s.archived ? 'Restore session' : 'Archive session'}
              </button>
              <small id="wk-archive-retention">
                {s.archived && s.archivedAt
                  ? 'Scheduled for deletion after ' +
                    new Intl.DateTimeFormat('en-GB', {
                      timeZone: 'Europe/Stockholm',
                      day: 'numeric', month: 'short', year: 'numeric',
                      hour: '2-digit', minute: '2-digit',
                    }).format(s.archivedAt + 7 * 24 * 60 * 60 * 1000) +
                    ' (Stockholm).'
                  : 'Archived sessions are deleted after 7 days.'}
              </small>
            </>}
          </div>
        )}
      </div>
    </article>
  );
}
