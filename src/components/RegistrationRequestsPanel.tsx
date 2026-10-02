import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, Check, ClipboardCheck, Copy, ExternalLink, Inbox, UserPlus, X } from 'lucide-react';
import { useAuth } from './AuthContext';
import { Badge } from './common/Badge';
import { Button } from './common/Button';
import { Card, CardHeader } from './common/Card';
import { EmptyState } from './common/EmptyState';
import { usePairStore } from '../stores/pairStore';
import {
  subscribeToRegistrationRequests,
  useRegistrationRequestStore,
} from '../stores/registrationRequestStore';
import { useToastStore } from '../stores/toastStore';
import { RegistrationWindowEditor } from './RegistrationWindowEditor';
import { useTournamentStore } from '../stores/tournamentStore';
import { formatStockholmDateTime } from '../utils/registrationWindow';
import type { Pair, RegistrationRequest } from '../types';
import { formatSkillLevel } from '../utils/formatters';
import { hasDuplicatePlayerInPairs } from '../utils/pairs';

export interface RegistrationRequestCategory {
  /** Category tournament id (requests are stored under it). */
  id: string;
  label: string;
}

interface RegistrationRequestsPanelProps {
  /** Tournament (or category tournament) shown by default. */
  tournamentId: string;
  /** @deprecated Unused: duplicate checks read the pair store for each request's own category. */
  pairs?: Pair[];
  /** All categories of the event: enables the per-category filter with counts. */
  categories?: RegistrationRequestCategory[];
  canManageTeams: boolean;
  title?: string;
  publicRegistrationTournamentId?: string;
}

function requestSort(a: RegistrationRequest, b: RegistrationRequest) {
  return a.createdAt.localeCompare(b.createdAt);
}

function requesterLabel(request: RegistrationRequest) {
  return request.requester.email || request.requester.phone || request.requester.name;
}

export function RegistrationRequestsPanel({
  tournamentId,
  categories,
  canManageTeams,
  title = 'Pending Requests',
  publicRegistrationTournamentId,
}: RegistrationRequestsPanelProps) {
  const { appUser, user } = useAuth();
  const addPair = usePairStore((s) => s.addPair);
  const rootTournament = useTournamentStore((s) => s.tournaments[publicRegistrationTournamentId || tournamentId]);
  const setPairCheckIn = usePairStore((s) => s.setPairCheckIn);
  const requestsRecord = useRegistrationRequestStore((s) => s.requests);
  const approveRegistrationRequest = useRegistrationRequestStore((s) => s.approveRegistrationRequest);
  const rejectRegistrationRequest = useRegistrationRequestStore((s) => s.rejectRegistrationRequest);
  const addToast = useToastStore((s) => s.addToast);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const resolvingRef = useRef(new Set<string>());
  // The filter follows the parent's active category tab until the organizer picks one.
  const [filterChoice, setFilterChoice] = useState<{ forTournament: string; value: string } | null>(null);
  const categoryFilter = filterChoice?.forTournament === tournamentId ? filterChoice.value : tournamentId;
  const setCategoryFilter = (value: string) => setFilterChoice({ forTournament: tournamentId, value });
  const [showWindow, setShowWindow] = useState(false);
  const categoryKey = categories?.map((category) => category.id).join('|') || '';
  const publicTargetId = publicRegistrationTournamentId || tournamentId;
  const publicRegistrationUrl = useMemo(() => {
    const route = `#/tournament/${publicTargetId}/join`;
    if (typeof window === 'undefined') return route;
    return `${window.location.origin}${window.location.pathname}${route}`;
  }, [publicTargetId]);

  // Requests live under each category tournament, so subscribe to all of them.
  const subscribedIds = useMemo(
    () => Array.from(new Set([tournamentId, ...(categoryKey ? categoryKey.split('|') : [])])).filter(Boolean),
    [tournamentId, categoryKey]
  );
  useEffect(() => {
    if (!canManageTeams) return undefined;
    const unsubscribers = subscribedIds.map((id) => subscribeToRegistrationRequests(id, () => {}));
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [canManageTeams, subscribedIds]);

  const categoryLabels = useMemo(
    () => new Map((categories || []).map((category) => [category.id, category.label])),
    [categories]
  );
  const allPending = useMemo(
    () => Object.values(requestsRecord)
      .filter((request) => request.status === 'pending')
      .filter((request) => (categories
        ? categoryLabels.has(request.tournamentId)
        : request.tournamentId === tournamentId))
      .sort(requestSort),
    [requestsRecord, tournamentId, categories, categoryLabels]
  );
  const countsByCategory = useMemo(() => {
    const counts = new Map<string, number>();
    allPending.forEach((request) => counts.set(request.tournamentId, (counts.get(request.tournamentId) || 0) + 1));
    return counts;
  }, [allPending]);
  const showAll = categoryFilter === '__all';
  const requests = useMemo(
    () => (categories && !showAll
      ? allPending.filter((request) => request.tournamentId === categoryFilter)
      : allPending),
    [allPending, categories, categoryFilter, showAll]
  );

  if (!canManageTeams) return null;

  const resolvedBy = appUser?.uid || user?.uid || 'local-organizer';

  const approveRequest = async (request: RegistrationRequest) => {
    // Synchronous guard: a double click must not add the team twice.
    if (resolvingRef.current.has(request.id)) return;
    resolvingRef.current.add(request.id);
    setResolvingId(request.id);
    const finish = () => {
      resolvingRef.current.delete(request.id);
      setResolvingId(null);
    };

    // Each request belongs to the category tournament it was submitted for.
    const targetId = request.tournamentId;
    if (categories && !categoryLabels.has(targetId)) {
      addToast({ type: 'error', message: 'This category no longer exists' });
      finish();
      return;
    }
    // Read straight from the store so retries and other categories see current data.
    const targetPairs = Object.values(usePairStore.getState().pairs)
      .filter((pair) => pair.tournamentId === targetId && pair.isActive !== false);

    let toastMessage = '';
    if (request.type === 'team_registration') {
      const sameTeam = targetPairs.find((pair) => pair.teamName.toLowerCase() === request.teamName.toLowerCase());
      const alreadyCreated = !!sameTeam
        && sameTeam.player1.name.trim().toLowerCase() === request.player1.name.trim().toLowerCase()
        && sameTeam.player2.name.trim().toLowerCase() === request.player2.name.trim().toLowerCase();

      // Retry-safe: if an earlier attempt created the team but failed to resolve
      // the request, finish resolving instead of reporting a duplicate.
      if (!alreadyCreated) {
        if (sameTeam) {
          addToast({ type: 'error', message: `"${request.teamName}" is already registered` });
          finish();
          return;
        }
        if (hasDuplicatePlayerInPairs(targetPairs, request.player1.name) || hasDuplicatePlayerInPairs(targetPairs, request.player2.name)) {
          addToast({ type: 'error', message: 'One of these players is already registered' });
          finish();
          return;
        }

        addPair({
          tournamentId: targetId,
          teamName: request.teamName,
          player1: {
            name: request.player1.name,
            phone: request.player1.phone,
            email: request.player1.email,
          },
          player2: {
            name: request.player2.name,
            phone: request.player2.phone,
            email: request.player2.email,
          },
          ...(request.skillLevel ? { skillLevel: request.skillLevel } : {}),
        });
      }
      toastMessage = `"${request.teamName}" approved`;
    } else {
      const pair = targetPairs.find((candidate) => candidate.id === request.pairId);
      if (!pair) {
        addToast({ type: 'error', message: 'Team no longer exists in this tournament' });
        finish();
        return;
      }
      setPairCheckIn(pair.id, true);
      toastMessage = `"${request.teamName}" checked in`;
    }

    const result = await approveRegistrationRequest(targetId, request.id, resolvedBy);
    finish();

    if (!result.ok) {
      addToast({
        type: 'error',
        message: request.type === 'team_registration'
          ? `${result.error} The team was added; press Approve again to finish.`
          : result.error,
      });
      return;
    }

    addToast({ type: 'success', message: toastMessage });
  };

  const rejectRequest = async (request: RegistrationRequest) => {
    setResolvingId(request.id);
    const result = await rejectRegistrationRequest(
      request.tournamentId,
      request.id,
      resolvedBy,
      'Rejected by organizer'
    );
    setResolvingId(null);

    if (!result.ok) {
      addToast({ type: 'error', message: result.error });
      return;
    }
    addToast({ type: 'success', message: `"${request.teamName}" request rejected` });
  };

  const copyPublicRegistrationLink = async () => {
    try {
      await navigator.clipboard.writeText(publicRegistrationUrl);
      addToast({ type: 'success', message: 'Public registration link copied' });
    } catch {
      addToast({ type: 'error', message: 'Failed to copy public registration link' });
    }
  };

  const openPublicRegistrationLink = () => {
    window.open(publicRegistrationUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <Card>
      <CardHeader
        title={title}
        subtitle={`${requests.length} pending captain request${requests.length === 1 ? '' : 's'}`}
        action={
          <>
            <Button size="sm" variant="secondary" onClick={copyPublicRegistrationLink}>
              <Copy size={13} /> Copy public form
            </Button>
            <Button size="sm" variant="ghost" onClick={openPublicRegistrationLink}>
              <ExternalLink size={13} /> Open form
            </Button>
          </>
        }
      />
      {rootTournament && (
        <div className="mb-4">
          <button
            type="button"
            aria-expanded={showWindow}
            onClick={() => setShowWindow((open) => !open)}
            className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-primary-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <CalendarClock size={13} />
            {rootTournament.registrationDeadlineAt
              ? `Registration closes ${formatStockholmDateTime(rootTournament.registrationDeadlineAt)}`
              : 'Set registration window'}
          </button>
          {showWindow && (
            <div className="mt-3">
              <RegistrationWindowEditor tournamentId={rootTournament.id} />
            </div>
          )}
        </div>
      )}

      {categories && categories.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter requests by category">
          {[{ id: '__all', label: 'All categories', count: allPending.length }, ...categories.map((category) => ({
            id: category.id,
            label: category.label,
            count: countsByCategory.get(category.id) || 0,
          }))].map((option) => {
            const active = categoryFilter === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => setCategoryFilter(option.id)}
                className={`inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-primary-600 bg-primary-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-primary-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {option.label}
                <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${
                  active ? 'bg-white/20' : option.count > 0 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-500'
                }`}>
                  {option.count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {requests.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="No pending requests"
          description="Share the public form above. New registrations and check-ins will appear here for approval."
        />
      ) : (
        <div className="space-y-3">
          {requests.map((request) => (
            <div
              key={request.id}
              className="rounded-lg border border-slate-200/80 bg-white/62 p-4 shadow-sm shadow-slate-950/5 dark:border-slate-800 dark:bg-slate-950/30"
            >
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={request.type === 'team_registration' ? 'info' : 'success'}>
                      {request.type === 'team_registration' ? (
                        <>
                          <UserPlus size={12} /> Registration
                        </>
                      ) : (
                        <>
                          <ClipboardCheck size={12} /> Check-in
                        </>
                      )}
                    </Badge>
                    {categories && categoryLabels.get(request.tournamentId) && (
                      <Badge variant="default">{categoryLabels.get(request.tournamentId)}</Badge>
                    )}
                    {request.type === 'team_registration' && request.skillLevel && (
                      <Badge variant="warning">{formatSkillLevel(request.skillLevel)}</Badge>
                    )}
                  </div>
                  <h3 className="mt-2 text-sm font-bold text-slate-950 dark:text-slate-100">{request.teamName}</h3>
                  {request.type === 'team_registration' ? (
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                      {request.player1.name} & {request.player2.name}
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                      Captain check-in requested
                    </p>
                  )}
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {request.requester.name} · {requesterLabel(request)}
                  </p>
                  {request.note && (
                    <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                      {request.note}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="success"
                    loading={resolvingId === request.id}
                    onClick={() => approveRequest(request)}
                  >
                    <Check size={13} /> Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={resolvingId === request.id}
                    onClick={() => rejectRequest(request)}
                  >
                    <X size={13} /> Reject
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
