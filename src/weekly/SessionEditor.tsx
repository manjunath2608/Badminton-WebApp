import { useId, useState, type FormEvent } from 'react';
import { CalendarDays, Check } from 'lucide-react';
import { courtCount, playersPerCourt } from './courts';
import { Modal } from '../components/common/Modal';
import { Button } from '../components/common/Button';
import {
  reviseSession,
  type Session,
  type SessionDraft,
  type Sessions,
} from './schedule';
import {
  dateForWeekday,
  halfHours,
  regularSlots,
  weekdayOf,
  weekdays,
} from './sessionSlots';
import { venues } from './venues';

export function SessionEditor({
  initial,
  defaultVenue,
  sessions = {},
  onSave,
  onClose,
}: {
  initial?: Session;
  defaultVenue?: string;
  sessions?: Sessions;
  onSave: (session: Session) => Promise<void>;
  onClose: () => void;
}) {
  const formId = useId();
  const [opened] = useState(() => new Date());
  const [draft, setDraft] = useState<SessionDraft>(
    () =>
      initial ?? {
        startsAt: '',
        venue: venues.find((v) => v === defaultVenue) ?? venues[0],
        duration: '2hrs',
        courts: '',
        players: '',
        notes: '',
        cancelled: false,
      },
  );
  const slots = regularSlots(draft.venue, sessions, opened);
  const nearest = slots[0].start < slots[1].start ? slots[0].day : slots[1].day;
  const [choice, setChoice] = useState(initial ? 'Custom' : nearest);
  const preset = slots.find((slot) => slot.day === choice);
  const startsAt = preset?.start ?? draft.startsAt;
  const [date = '', time = ''] = startsAt.split('T');
  const courts = courtCount(draft.courts);
  const prior =
    !initial &&
    Object.values(sessions)
      .filter(
        (s) =>
          s.venue === draft.venue &&
          !s.cancelled &&
          s.startsAt < startsAt &&
          courtCount(s.courts),
      )
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt))[0];
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      if (!draft.venue.trim()) throw Error('Choose a venue.');
      if (!courts && (!initial || initial.courts !== draft.courts))
        throw Error(
          'Enter court numbers such as 6,7,8,9 or a count such as 4 courts.',
        );
      await onSave(
        reviseSession(
          { ...draft, startsAt, venue: draft.venue.trim() },
          initial,
        ),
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
      footer={
        <div className="wk-session-actions">
          <Button
            type="button"
            variant="secondary"
            disabled={saving}
            onClick={onClose}
          >
            Close
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {initial ? 'Save session' : 'Create session'}
          </Button>
        </div>
      }
    >
      <form
        id={formId}
        onSubmit={submit}
        className="wk wk-form-sheet wk-session-form"
      >
        <fieldset disabled={saving} className="wk-session-fields">
          <fieldset className="wk-choice-field">
            <legend>Venue</legend>
            <div className="wk-radio-choices">
              {[
                ...venues,
                ...(initial?.venue && !venues.includes(initial.venue)
                  ? [initial.venue]
                  : []),
              ].map((venue) => (
                <label key={venue} data-venue={venue.trim().toLowerCase()}>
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
          {!initial && (
            <fieldset className="wk-session-slots">
              <legend>
                Start time <small>Stockholm</small>
              </legend>
              <div className="wk-slot-options">
                {slots.map((slot) => (
                  <button
                    key={slot.day}
                    type="button"
                    aria-pressed={choice === slot.day}
                    onClick={() => setChoice(slot.day)}
                  >
                    <span>
                      {slot.day}
                      {choice === slot.day && (
                        <Check size={16} aria-hidden="true" />
                      )}
                    </span>
                    <strong>{slot.time}</strong>
                    <small>{slot.dateLabel}</small>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="wk-custom-slot"
                aria-expanded={!preset}
                onClick={() => {
                  if (preset) {
                    setDraft({ ...draft, startsAt });
                    setChoice('Custom');
                  } else setChoice(nearest);
                }}
              >
                <CalendarDays size={16} aria-hidden="true" /> Custom date and
                time
              </button>
            </fieldset>
          )}
          {!preset && (
            <div className="wk-session-pair wk-custom-start">
              <label>
                Start day
                <select
                  aria-label="Start day"
                  value={weekdayOf(date)}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      startsAt:
                        dateForWeekday(date, Number(e.target.value)) +
                        'T' +
                        time,
                    })
                  }
                >
                  {weekdays.map((day, index) => (
                    <option key={day} value={index}>
                      {day}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Session date
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      startsAt: e.target.value + 'T' + time,
                    })
                  }
                />
              </label>
              <label>
                Start time (Stockholm)
                <select
                  required
                  value={time}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      startsAt: date + 'T' + e.target.value,
                    })
                  }
                >
                  {!halfHours.includes(time) && (
                    <option
                      value={time}
                      disabled={initial?.startsAt !== startsAt}
                    >
                      {initial?.startsAt === startsAt
                        ? time + ' (existing)'
                        : 'Choose a time'}
                    </option>
                  )}
                  {halfHours.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <div className="wk-session-pair">
            <label>
              Court numbers
              <input
                type="text"
                required={!initial}
                value={draft.courts}
                placeholder="e.g. 6,7,8"
                onChange={(e) => setDraft({ ...draft, courts: e.target.value })}
              />
            </label>
            <label>
              Duration
              <input
                type="text"
                value={draft.duration}
                onChange={(e) =>
                  setDraft({ ...draft, duration: e.target.value })
                }
              />
            </label>
          </div>
          {prior && !draft.courts && (
            <button
              type="button"
              className="wk-use-courts"
              onClick={() => setDraft({ ...draft, courts: prior.courts })}
            >
              Use previous courts · {prior.courts}
            </button>
          )}
          {courts && (
            <p className="wk-capacity-note" role="status">
              {courts} {courts === 1 ? 'court' : 'courts'} × {playersPerCourt}{' '}
              players = <strong>{courts * playersPerCourt} places</strong>
            </p>
          )}
          <details
            className="wk-session-notes"
            open={initial?.notes ? true : undefined}
          >
            <summary>Public session notes</summary>
            <textarea
              aria-label="Public session notes"
              value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
            />
          </details>
          {initial && (
            <label className="wk-session-cancel">
              <input
                type="checkbox"
                checked={draft.cancelled}
                onChange={(e) =>
                  setDraft({ ...draft, cancelled: e.target.checked })
                }
              />{' '}
              Session cancelled
            </label>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
      </form>
    </Modal>
  );
}
