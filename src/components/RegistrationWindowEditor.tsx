import { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { Button } from './common/Button';
import { Input } from './common/Input';
import { useTournamentStore } from '../stores/tournamentStore';
import { useToastStore } from '../stores/toastStore';
import { isAutoAcceptEnabled } from '../utils/registrationAutoAccept';
import {
  REGISTRATION_TIME_ZONE,
  formatStockholmDateTime,
  instantToStockholmLocal,
  isRegistrationStatus,
  stockholmLocalToInstant,
} from '../utils/registrationWindow';

interface RegistrationWindowEditorProps {
  /** The root tournament; category tournaments inherit its window. */
  tournamentId: string;
}

/**
 * Organizer control for the public registration window. Values are entered and
 * shown in Europe/Stockholm time and stored as absolute ISO instants.
 */
export function RegistrationWindowEditor({ tournamentId }: RegistrationWindowEditorProps) {
  const tournament = useTournamentStore((s) => s.tournaments[tournamentId]);
  const updateTournament = useTournamentStore((s) => s.updateTournament);
  const addToast = useToastStore((s) => s.addToast);
  const savedOpens = instantToStockholmLocal(tournament?.registrationOpensAt);
  const savedDeadline = instantToStockholmLocal(tournament?.registrationDeadlineAt);
  const [opens, setOpens] = useState(savedOpens);
  const [deadline, setDeadline] = useState(savedDeadline);
  const [error, setError] = useState<string | null>(null);

  if (!tournament) return null;
  const editable = isRegistrationStatus(tournament.status);
  const autoAccept = isAutoAcceptEnabled(tournament, {});
  const dirty = opens !== savedOpens || deadline !== savedDeadline;

  const save = () => {
    const opensAt = opens ? stockholmLocalToInstant(opens) : null;
    const deadlineAt = deadline ? stockholmLocalToInstant(deadline) : null;
    if (opens && !opensAt) return setError('Enter a valid opening date and time');
    if (deadline && !deadlineAt) return setError('Enter a valid closing date and time');
    if (opensAt && deadlineAt && Date.parse(deadlineAt) <= Date.parse(opensAt)) {
      return setError('The closing time must be after the opening time');
    }
    setError(null);
    // '' (not undefined) so the cleared value propagates through sync as an overwrite.
    updateTournament(tournament.id, {
      registrationOpensAt: opensAt || '',
      registrationDeadlineAt: deadlineAt || '',
    });
    addToast({ type: 'success', message: deadlineAt ? 'Registration window saved' : 'Registration window cleared' });
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-100 text-primary-700">
          <CalendarClock size={16} />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900">Registration window</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Times are in {REGISTRATION_TIME_ZONE} (24h). Leave the closing time empty to keep registration open until the event starts.
          </p>
        </div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Input
          type="datetime-local"
          label="Opens (optional)"
          aria-label="Registration opens"
          value={opens}
          onChange={(event) => setOpens(event.target.value)}
          disabled={!editable}
        />
        <Input
          type="datetime-local"
          label="Closes (deadline)"
          aria-label="Registration closes"
          value={deadline}
          onChange={(event) => setDeadline(event.target.value)}
          disabled={!editable}
        />
      </div>
      <label className="mt-4 flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={!autoAccept}
          aria-describedby={`review-hint-${tournament.id}`}
          onChange={(event) => {
            const review = event.target.checked;
            // Same underlying field as before: review ON means automatic adding OFF.
            updateTournament(tournament.id, { autoAcceptRegistrations: !review });
            addToast({
              type: 'success',
              message: review
                ? 'Registrations now wait for your review'
                : 'New registrations will be added automatically',
            });
          }}
          className="mt-0.5 h-4 w-4 accent-primary-600"
        />
        <span>
          <span className="block text-sm font-semibold text-slate-900">
            Review registrations before adding them
          </span>
          <span id={`review-hint-${tournament.id}`} className="block text-xs text-slate-500">
            Off: new teams are added to their category automatically while an organizer has the app open.
            On: every request waits in the list so you can check it and choose the category when you approve.
          </span>
        </span>
      </label>
      {error && <p role="alert" className="mt-2 text-xs font-medium text-red-600">{error}</p>}
      {tournament.registrationDeadlineAt && !dirty && (
        <p className="mt-2 text-xs text-slate-500">
          Saved: closes {formatStockholmDateTime(tournament.registrationDeadlineAt)}
        </p>
      )}
      {!editable && (
        <p className="mt-2 text-xs text-slate-500">The window is locked once the event has started.</p>
      )}
      {editable && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={save} disabled={!dirty}>Save window</Button>
          {(opens || deadline) && (
            <Button size="sm" variant="ghost" onClick={() => { setOpens(''); setDeadline(''); setError(null); }}>
              Clear
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
