import type { RegistrationRequest } from '../../types';
import { soloCategoryId } from '../../utils/registrationContacts';

/** Category a request belongs to right now (a solo player an organizer moved follows the move). */
export function requestCategoryId(request: RegistrationRequest): string {
  return request.type === 'solo_registration' ? soloCategoryId(request) : request.tournamentId;
}

/**
 * Pending requests the Inbox lists for these category tournaments (teams, check-ins, solo players and
 * team-up requests). The Teams page uses it for the Inbox tab count while the panel is not on screen.
 */
export function countPendingRequests(
  requests: Record<string, RegistrationRequest>,
  tournamentIds: ReadonlySet<string>,
): number {
  return Object.values(requests).filter((request) => (
    request.status === 'pending' && tournamentIds.has(requestCategoryId(request))
  )).length;
}
