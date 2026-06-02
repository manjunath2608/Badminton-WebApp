import { useEffect, useMemo, useState } from 'react';
import { Check, ClipboardCheck, Copy, ExternalLink, Inbox, UserPlus, X } from 'lucide-react';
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
import type { Pair, RegistrationRequest } from '../types';
import { formatSkillLevel } from '../utils/formatters';
import { hasDuplicatePlayerInPairs } from '../utils/pairs';

interface RegistrationRequestsPanelProps {
  tournamentId: string;
  pairs: Pair[];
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
  pairs,
  canManageTeams,
  title = 'Pending Requests',
  publicRegistrationTournamentId,
}: RegistrationRequestsPanelProps) {
  const { appUser, user } = useAuth();
  const addPair = usePairStore((s) => s.addPair);
  const setPairCheckIn = usePairStore((s) => s.setPairCheckIn);
  const requestsRecord = useRegistrationRequestStore((s) => s.requests);
  const approveRegistrationRequest = useRegistrationRequestStore((s) => s.approveRegistrationRequest);
  const rejectRegistrationRequest = useRegistrationRequestStore((s) => s.rejectRegistrationRequest);
  const addToast = useToastStore((s) => s.addToast);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const publicTargetId = publicRegistrationTournamentId || tournamentId;
  const publicRegistrationUrl = useMemo(() => {
    const route = `#/tournament/${publicTargetId}/join`;
    if (typeof window === 'undefined') return route;
    return `${window.location.origin}${window.location.pathname}${route}`;
  }, [publicTargetId]);

  useEffect(() => {
    if (!canManageTeams || !tournamentId) return undefined;
    return subscribeToRegistrationRequests(tournamentId, () => {});
  }, [canManageTeams, tournamentId]);

  const requests = useMemo(
    () => Object.values(requestsRecord)
      .filter((request) => request.tournamentId === tournamentId && request.status === 'pending')
      .sort(requestSort),
    [requestsRecord, tournamentId]
  );

  if (!canManageTeams) return null;

  const resolvedBy = appUser?.uid || user?.uid || 'local-organizer';

  const approveRequest = async (request: RegistrationRequest) => {
    setResolvingId(request.id);

    if (request.type === 'team_registration') {
      if (pairs.some((pair) => pair.teamName.toLowerCase() === request.teamName.toLowerCase())) {
        addToast({ type: 'error', message: `"${request.teamName}" is already registered` });
        setResolvingId(null);
        return;
      }
      if (hasDuplicatePlayerInPairs(pairs, request.player1.name) || hasDuplicatePlayerInPairs(pairs, request.player2.name)) {
        addToast({ type: 'error', message: 'One of these players is already registered' });
        setResolvingId(null);
        return;
      }

      addPair({
        tournamentId,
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
    } else {
      const pair = pairs.find((candidate) => candidate.id === request.pairId);
      if (!pair) {
        addToast({ type: 'error', message: 'Team no longer exists in this tournament' });
        setResolvingId(null);
        return;
      }
      setPairCheckIn(pair.id, true);
    }

    const result = await approveRegistrationRequest(tournamentId, request.id, resolvedBy);
    setResolvingId(null);

    if (!result.ok) {
      addToast({ type: 'error', message: result.error });
      return;
    }

    addToast({
      type: 'success',
      message: request.type === 'team_registration'
        ? `"${request.teamName}" approved`
        : `"${request.teamName}" checked in`,
    });
  };

  const rejectRequest = async (request: RegistrationRequest) => {
    setResolvingId(request.id);
    const result = await rejectRegistrationRequest(
      tournamentId,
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
