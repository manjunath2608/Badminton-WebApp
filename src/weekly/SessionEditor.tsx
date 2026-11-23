import { useState, type FormEvent } from 'react';
import { courtCount, playersPerCourt } from './courts';
import { Modal } from '../components/common/Modal';
import { Button } from '../components/common/Button';
import { reviseSession, type Session, type SessionDraft } from './schedule';

const fieldClass =
  'mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2.5 text-base text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white';
const venues = ['Frescati', 'Sollentuna'];
const fields = [
  ['startsAt', 'Date and time in Stockholm', 'datetime-local'],
  ['duration', 'Duration', 'text'],
  ['courts', 'Court numbers', 'text'],
] as const;

export function SessionEditor({
  initial,
  onSave,
  onClose,
}: {
  initial?: Session;
  onSave: (session: Session) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<SessionDraft>(
    initial ?? {
      startsAt: '',
      venue: '',
      duration: '2hrs',
      courts: '',
      players: '',
      notes: '',
      cancelled: false,
    },
  );
  const courts = courtCount(draft.courts);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (!draft.venue.trim()) throw new Error('Choose a venue.');
      if (!courts && (!initial || initial.courts !== draft.courts))
        throw Error(
          'Enter court numbers such as 6,7,8,9 or a count such as 4 courts.',
        );
      await onSave(
        reviseSession({ ...draft, venue: draft.venue.trim() }, initial),
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save the session.',
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal
      isOpen
      onClose={() => {
        if (!saving) onClose();
      }}
      title={initial ? 'Edit session' : 'New session'}
    >
      <form onSubmit={submit} className="wk wk-form-sheet space-y-4">
        <fieldset className="wk-choice-field">
          <legend>Venue</legend>
          <div className="wk-radio-choices">
            {[
              ...venues,
              ...(initial?.venue && !venues.includes(initial.venue)
                ? [initial.venue]
                : []),
            ].map((venue) => (
              <label key={venue}>
                <input
                  type="radio"
                  name="venue"
                  required
                  value={venue}
                  checked={draft.venue === venue}
                  onChange={() => setDraft({ ...draft, venue })}
                />
                <span>{venue}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map(([key, label, type]) => (
            <label key={key} className="text-sm font-semibold">
              {label}
              <input
                className={fieldClass}
                type={type}
                required={key === 'startsAt'}
                value={draft[key]}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <p className="wk-sub">
          {courts
            ? courts +
              (courts === 1 ? ' court' : ' courts') +
              ' × ' +
              playersPerCourt +
              ' players = ' +
              courts * playersPerCourt +
              ' places'
            : 'Enter court numbers (6,7,8,9) or a count (4 courts). Each court has 5 places.'}
        </p>
        <label className="block text-sm font-semibold">
          Public session notes
          <textarea
            className={fieldClass}
            value={draft.notes}
            onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
          />
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={draft.cancelled}
            onChange={(e) =>
              setDraft({ ...draft, cancelled: e.target.checked })
            }
          />{' '}
          Session cancelled
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="flex gap-2">
          <Button type="submit" loading={saving}>
            Save session
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={saving}
            onClick={onClose}
          >
            Close
          </Button>
        </div>
      </form>
    </Modal>
  );
}
