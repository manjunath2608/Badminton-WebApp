import { useRef, useState } from 'react';
import { Check, Plus, Search, UserPlus, X } from 'lucide-react';
import { checkName, normalizeName, rosterNames, type Stats } from './club';
import { maxExtraPlayers, sessionCapacity } from './courts';
import type { Session } from './schedule';

export function PlayerPicker({
  session,
  directory,
  onAdd,
  onClose,
  busy,
}: {
  session: Session;
  directory: Stats['directory'];
  onAdd: (players: string[], destination: 'add' | 'wait') => void;
  onClose: () => void;
  busy: boolean;
}) {
  const capacity = sessionCapacity(session);
  const count = rosterNames(session.players).length;
  const remaining = capacity ? Math.max(0, capacity - count) : undefined;
  const [destination, setDestination] = useState<'add' | 'wait'>(
    remaining === 0 ? 'wait' : 'add',
  );
  const search = useRef<HTMLInputElement>(null);
  const [list, setList] = useState<'quick' | 'all' | 'closed'>('quick');
  const [query, setQuery] = useState(''),
    [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState('');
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
  const limit = capacity ? capacity + maxExtraPlayers : Infinity;
  const extraLeft = limit - count;
  const exceedsLimit = destination === 'add' && players.length > extraLeft;
  const overCapacity =
    destination === 'add' &&
    remaining !== undefined &&
    players.length > remaining;
  const showResults =
    choices.length > 0 && (!!term || list !== 'closed' || !selected.length);
  const quickPick = !term && list !== 'all';
  const visibleChoices = quickPick
    ? [...choices].sort((a, b) => b.sessions - a.sessions).slice(0, 4)
    : choices;

  const browseButton = (
    <button
      className="wk-picker-link"
      type="button"
      aria-label="Browse players"
      onClick={() => setList('all')}
    >
      Browse all {choices.length}
    </button>
  );

  function toggle(raw: string, dismissKeyboard = false) {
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
        setList('closed');
        if (dismissKeyboard) search.current?.blur();
        else search.current?.focus({ preventScroll: true });
      }
      setQuery('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check the player name.');
    }
  }
  return (
    <form
      className="wk-picker"
      aria-label="Add players"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit && !exceedsLimit && !busy) {
          try {
            onAdd(players.map(checkName), destination);
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Check the player name.');
          }
        }
      }}
    >
      <header className="wk-picker-head">
        <h3>
          <UserPlus size={19} aria-hidden="true" /> Add players
        </h3>
        <div>
          {remaining !== undefined && (
            <span className="wk-picker-capacity">
              {remaining === 0
                ? 'Roster full'
                : remaining === 1
                  ? '1 spot open'
                  : remaining + ' spots open'}
            </span>
          )}
          <button
            type="button"
            className="wk-picker-icon"
            aria-label="Close player picker"
            disabled={busy}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
      </header>
      <fieldset disabled={busy}>
        <div className="wk-search">
          <Search size={16} />
          <input
            ref={search}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            aria-label="Find or create a player"
            placeholder="Find or add a player"
            maxLength={80}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setError('');
            }}
          />
          {query && (
            <button
              type="button"
              className="wk-picker-icon"
              aria-label="Clear player search"
              onClick={() => {
                setQuery('');
                setError('');
                search.current?.focus();
              }}
            >
              <X size={16} />
            </button>
          )}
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
            {!term && choices.length > 0 && !showResults && browseButton}
          </div>
        )}
        {!term && showResults && (
          <div className="wk-picker-list-head">
            <span>{quickPick ? 'Quick picks' : 'Available players'}</span>
            {choices.length > visibleChoices.length && browseButton}
          </div>
        )}
        {showResults && (
          <div
            className="wk-picker-choices wk-scroll-list"
            role="group"
            aria-label="Matching players"
          >
            {visibleChoices.map((p) => (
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
                onClick={(event) =>
                  toggle(
                    p.name,
                    event.detail > 0 &&
                      window.matchMedia('(pointer: coarse)').matches,
                  )
                }
              >
                <span>{p.name}</span>
                {chosen.has(normalizeName(p.name)) ? (
                  <Check size={16} />
                ) : (
                  <Plus size={16} />
                )}
              </button>
            ))}
          </div>
        )}
        <div className="wk-picker-feedback">
          {isNew && (
            <button type="button" onClick={() => toggle(query)}>
              <UserPlus size={14} />{' '}
              {choices.length
                ? 'Use new name “' + query.trim() + '”'
                : 'Select and enter another name'}
            </button>
          )}
          {(taken.has(term) || (!choices.length && !isNew)) && (
            <small>
              {taken.has(term)
                ? 'Already on this session’s roster or waitlist.'
                : 'Enter a name to add someone new.'}
            </small>
          )}
        </div>
        {exceedsLimit ? (
          <p role="alert">
            Maximum {limit} players including both extra places.
            {count >= limit
              ? ' Use the waitlist.'
              : ' Select fewer players or choose Waitlist.'}
          </p>
        ) : overCapacity ? (
          <small role="status">This selection needs a capacity override.</small>
        ) : (
          remaining === 0 &&
          count < limit && (
            <small>
              Choose Unpaid roster to add up to {extraLeft} extra{' '}
              {extraLeft === 1 ? 'player' : 'players'} with confirmation.
            </small>
          )
        )}
        {error && <p role="alert">{error}</p>}
        <div className="wk-picker-footer">
          <div className="wk-segment" role="group" aria-label="Add players to">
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
          <button
            className="wk-btn"
            type="submit"
            disabled={!canSubmit || exceedsLimit || busy}
          >
            <UserPlus size={15} />{' '}
            {busy
              ? 'Saving…'
              : players.length
                ? 'Add ' + playerLabel + ' to ' + destinationLabel
                : 'Add to ' + destinationLabel}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
