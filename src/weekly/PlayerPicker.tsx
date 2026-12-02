import { useRef, useState } from 'react';
import { Check, Plus, Search, UserPlus, X } from 'lucide-react';
import {
  changeRoster,
  checkName,
  normalizeName,
  rosterNames,
  type Stats,
} from './club';
import { sessionCapacity } from './courts';
import { reviseSession, type Session } from './schedule';

export function PlayerPicker({
  session,
  directory,
  onSave,
  onClose,
  onAdded,
}: {
  session: Session;
  directory: Stats['directory'];
  onSave: (s: Session) => Promise<void>;
  onClose: () => void;
  onAdded: (message: string) => void;
}) {
  const capacity = sessionCapacity(session);
  const remaining = capacity
    ? Math.max(0, capacity - rosterNames(session.players).length)
    : undefined;
  const [destination, setDestination] = useState<'add' | 'wait'>(
    remaining === 0 ? 'wait' : 'add',
  );
  const search = useRef<HTMLInputElement>(null);
  const [browse, setBrowse] = useState(true);
  const [query, setQuery] = useState(''),
    [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const taken = new Set(
    [
      ...rosterNames(session.players),
      ...rosterNames(session.waitlist ?? ''),
    ].map(normalizeName),
  );
  const term = normalizeName(query);
  const choices = directory.filter(
    (p) =>
      !taken.has(normalizeName(p.name)) && normalizeName(p.name).includes(term),
  );
  const chosen = new Set(selected.map(normalizeName));
  const exact = directory.find((p) => normalizeName(p.name) === term);
  const isNew = !!term && !exact && !taken.has(term);
  const typedName = exact?.name ?? query.trim();
  // A partial search needs an explicit choice when it matches directory names.
  const resolved =
    !!term &&
    !taken.has(term) &&
    (!!exact || chosen.has(term) || !choices.length);
  const players =
    resolved && !chosen.has(term) ? [...selected, typedName] : selected;
  const destinationLabel = destination === 'wait' ? 'waitlist' : 'roster';
  const playerLabel =
    players.length === 1 ? players[0] : players.length + ' players';
  const canSubmit = players.length > 0 && (!term || resolved);
  const overCapacity =
    destination === 'add' &&
    remaining !== undefined &&
    players.length > remaining;
  function toggle(raw: string) {
    try {
      const name = checkName(raw),
        key = normalizeName(name);
      if (!chosen.has(key) && taken.has(key))
        throw Error('This player is already on the roster or waitlist.');
      setSelected((previous) =>
        previous.some((n) => normalizeName(n) === key)
          ? previous.filter((n) => normalizeName(n) !== key)
          : [...previous, name],
      );
      setError('');
      if (term) {
        setBrowse(false);
        search.current?.focus({ preventScroll: true });
      }
      setQuery('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check the player name.');
    }
  }
  async function add() {
    if (!canSubmit || overCapacity || busy) return;
    setBusy(true);
    setError('');
    try {
      const updated = players.reduce(
        (s, name) => changeRoster(s, name, destination),
        session,
      );
      await onSave(reviseSession(updated, session));
      onAdded(
        players.length +
          ' ' +
          (players.length === 1 ? 'player' : 'players') +
          ' added to the ' +
          (destination === 'wait' ? 'waitlist.' : 'roster.'),
      );
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add players.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="wk-picker"
      aria-label="Add players"
      onSubmit={(event) => {
        event.preventDefault();
        void add();
      }}
    >
      <div className="wk-section-title">
        <h3>
          <UserPlus size={16} /> Add players
        </h3>
        <button
          type="button"
          aria-label="Close player picker"
          className="wk-mini"
          disabled={busy}
          onClick={onClose}
        >
          <X size={15} />
        </button>
      </div>
      <fieldset disabled={busy}>
        <div className="wk-segment" aria-label="Add players to">
          {(['add', 'wait'] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={destination === value}
              onClick={() => setDestination(value)}
            >
              {value === 'add' ? 'Unpaid roster' : 'Waitlist'}
            </button>
          ))}
        </div>
        {selected.length > 0 && (
          <div
            className="wk-picker-selection"
            role="group"
            aria-label="Selected players"
          >
            <span>Selected</span>
            {selected.map((n) => (
              <button
                type="button"
                key={n}
                onClick={() => toggle(n)}
                aria-label={'Deselect ' + n}
              >
                {n} <X size={12} />
              </button>
            ))}
          </div>
        )}
        <label className="wk-search">
          <Search size={16} />
          <input
            ref={search}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            aria-label="Find or create a player"
            placeholder="Search players or enter a new name"
            maxLength={80}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setError('');
            }}
          />
        </label>
        {!term && selected.length > 0 && !browse ? (
          <button
            type="button"
            className="wk-mini wk-browse-players"
            onClick={() => setBrowse(true)}
          >
            Browse players
          </button>
        ) : (
          <div
            className="wk-picker-choices wk-scroll-list"
            role="group"
            aria-label="Matching players"
          >
            {choices.map((p) => (
              <button
                type="button"
                key={p.name}
                aria-pressed={chosen.has(normalizeName(p.name))}
                onMouseDown={(event) => {
                  // Keep the keyboard from rewriting the query between a press and its click.
                  if (
                    document.activeElement === search.current &&
                    event.button === 0
                  )
                    event.preventDefault();
                }}
                onClick={() => toggle(p.name)}
              >
                {chosen.has(normalizeName(p.name)) ? (
                  <Check size={14} />
                ) : (
                  <Plus size={14} />
                )}{' '}
                {p.name}
              </button>
            ))}
          </div>
        )}
        <div className="wk-picker-feedback">
          {isNew && (
            <button type="button" onClick={() => toggle(query)}>
              <UserPlus size={14} /> Select “{query.trim()}” for batch
            </button>
          )}
          {term && !resolved && choices.length > 0 && !taken.has(term) && (
            <small>Choose a matching player or select the typed name.</small>
          )}
          {(taken.has(term) || (!choices.length && !isNew)) && (
            <small>
              {taken.has(term)
                ? 'Already on this session’s roster or waitlist.'
                : 'No matching players.'}
            </small>
          )}
        </div>
        {overCapacity && (
          <p role="alert">
            Only {remaining} spaces available. Select fewer players or choose
            Waitlist.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <button
          className="wk-btn"
          type="submit"
          disabled={!canSubmit || overCapacity || busy}
        >
          <UserPlus size={15} />{' '}
          {busy
            ? 'Saving…'
            : players.length
              ? 'Add ' + playerLabel + ' to ' + destinationLabel
              : 'Add to ' + destinationLabel}
        </button>
      </fieldset>
    </form>
  );
}
