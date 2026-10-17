import { Link } from 'react-router-dom';
import { CalendarClock, Link2 } from 'lucide-react';
import { SummaryStrip } from '../layout/SummaryStrip';
import type { SectionStatus } from '../layout/status';
import { IconButton } from '../common/IconButton';
import { buttonClasses } from '../common/buttonStyles';
import { usePermissions } from '../../hooks/usePermissions';
import { useRegistrationWindow } from '../../hooks/useRegistrationWindow';
import { useShareLinks } from '../../hooks/useShareLinks';
import { useTournamentStore } from '../../stores/tournamentStore';
import { isAutoAcceptEnabled } from '../../utils/registrationAutoAccept';
import { formatStockholmDateTime } from '../../utils/registrationWindow';
import { getPublicRootTournamentId } from '../../utils/shareLinks';

export interface RegistrationStatusStripProps {
  tournamentId: string;
  /** Adds a one-tap "Copy registration link" button (only for roles that may share). */
  showCopyLink?: boolean;
}

/**
 * Read-only registration status for Teams and Today (prep): "Open · closes ... · new sign-ups added
 * automatically". Always resolves the ROOT event (the parent for a category). The only editor lives in
 * Settings > Registration: the `Edit` link goes there and is shown only when `canEditSettings`
 * (editors see the strip without it). Returns null when the tournament does not exist.
 */
export function RegistrationStatusStrip({ tournamentId, showCopyLink = false }: RegistrationStatusStripProps) {
  const tournaments = useTournamentStore((s) => s.tournaments);
  const { canEditSettings, canShareTournament } = usePermissions();
  const rootId = getPublicRootTournamentId(tournaments, tournamentId);
  const root = tournaments[rootId];
  const windowState = useRegistrationWindow(root);
  const { copyRegistrationLink } = useShareLinks(tournamentId);

  if (!root || !windowState) return null;

  const autoAdd = isAutoAcceptEnabled(root, tournaments);
  const reviewNote = autoAdd ? 'new sign-ups added automatically' : 'you review each sign-up';

  let text: string;
  let status: SectionStatus;
  if (windowState.phase === 'closed') {
    text = 'Closed';
    status = 'neutral';
  } else if (windowState.phase === 'before_open') {
    text = `Opens ${formatStockholmDateTime(windowState.opensAt)}`;
    status = 'neutral';
  } else if (!windowState.opensAt && !windowState.deadlineAt) {
    text = 'Not set';
    status = 'attention';
  } else {
    text = windowState.deadlineAt ? `Open · closes ${formatStockholmDateTime(windowState.deadlineAt)}` : 'Open';
    status = 'ok';
  }
  const value = windowState.phase === 'closed' ? text : `${text} · ${reviewNote}`;

  const showCopy = showCopyLink && canShareTournament;
  const action = canEditSettings || showCopy ? (
    <>
      {showCopy && (
        <IconButton aria-label="Copy registration link" title="Copy registration link" variant="outline" size="md" className="sm:h-10 sm:w-10" onClick={() => { void copyRegistrationLink(); }}>
          <Link2 size={16} aria-hidden="true" />
        </IconButton>
      )}
      {canEditSettings && (
        <Link to={`/tournament/${rootId}/setup?section=registration`} className={buttonClasses('secondary', 'sm', 'min-h-11 sm:min-h-10')}>
          Edit
        </Link>
      )}
    </>
  ) : undefined;

  return <SummaryStrip icon={CalendarClock} label="Registration" value={value} status={status} action={action} />;
}
