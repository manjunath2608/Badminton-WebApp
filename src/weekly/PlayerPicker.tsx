import { useState } from 'react';
import { Check, Plus, Search, UserPlus, X } from 'lucide-react';
import { changeRoster, checkName, normalizeName, type Stats } from './club';
import { playerNames, reviseSession, type Session } from './schedule';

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
  const remaining = session.capacity
    ? Math.max(0, session.capacity - playerNames(session.players).length)
    : undefined;
  const [destination, setDestination] = useState<'add' | 'wait'>(
    remaining === 0 ? 'wait' : 'add',
  );
  const [query, setQuery] = useState(''),
    [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const taken = new Set(
    [
      ...playerNames(session.players),
      ...playerNames(session.waitlist ?? ''),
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
  const overCapacity =
    destination === 'add' &&
    remaining !== undefined &&
    selected.length > remaining;
  function toggle(raw: string) {
    try {
      const name = checkName(raw),
        key = normalizeName(name);
      if (taken.has(key))
        throw Error('This player is already on the roster or waitlist.');
      setSelected((previous) =>
        previous.some((n) => normalizeName(n) === key)
          ? previous.filter((n) => normalizeName(n) !== key)
          : [...previous, name],
      );
      setError('');
      setQuery('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check the player name.');
    }
  }
  async function add() {
    setBusy(true);
    setError('');
    try {
      const updated = selected.reduce(
        (s, name) => changeRoster(s, name, destination),
        session,
      );
      await onSave(reviseSession(updated, session));
      onAdded(
        selected.length +
          ' ' +
          (selected.length === 1 ? 'player' : 'players') +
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
    <section className="wk-picker" aria-label="Add players">
      <div className="wk-section-title">
        <h3>
          <UserPlus size={16} /> Add players
        </h3>
        <button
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
              key={value}
              aria-pressed={destination === value}
              onClick={() => setDestination(value)}
            >
              {value === 'add' ? 'Unpaid roster' : 'Waitlist'}
            </button>
          ))}
        </div>
        <label className="wk-search">
          <Search size={16} />
          <input
            autoFocus
            aria-label="Find or create a player"
            placeholder="Search players or enter a new name"
            maxLength={80}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && term) {
                e.preventDefault();
                const match =
                  exact?.name ??
                  (choices.length === 1 ? choices[0].name : undefined) ??
                  (!choices.length && isNew ? query : undefined);
                if (match) toggle(match);
              }
            }}
          />
        </label>
        <div className="wk-picker-choices">
          {choices.slice(0, 8).map((p) => (
            <button
              key={p.name}
              aria-pressed={chosen.has(normalizeName(p.name))}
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
          {isNew && (
            <button onClick={() => toggle(query)}>
              <UserPlus size={14} /> New player “{query.trim()}”
            </button>
          )}
          {!choices.length && !isNew && (
            <small>
              {taken.has(term)
                ? 'Already on this session’s roster or waitlist.'
                : 'No matching players.'}
            </small>
          )}
        </div>
        {selected.length > 0 && (
          <div className="wk-picker-selection" aria-label="Selected players">
            {selected.map((n) => (
              <button
                key={n}
                onClick={() => toggle(n)}
                aria-label={'Deselect ' + n}
              >
                {n} <X size={12} />
              </button>
            ))}
          </div>
        )}
        {overCapacity && (
          <p role="alert">
            Only {remaining} spaces available. Select fewer players or choose
            Waitlist.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <button
          className="wk-btn"
          disabled={!selected.length || overCapacity || busy}
          onClick={add}
        >
          <UserPlus size={15} />{' '}
          {busy
            ? 'Saving…'
            : selected.length
              ? 'Add ' +
                selected.length +
                ' ' +
                (selected.length === 1 ? 'player' : 'players')
              : 'Add selected players'}
        </button>
      </fieldset>
    </section>
  );
}
