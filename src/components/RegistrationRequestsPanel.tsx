import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Banknote, CalendarClock, Check, ClipboardCheck, Copy, ExternalLink, FolderInput, Handshake, Inbox, UserPlus, X } from 'lucide-react';
import { useAuth } from './AuthContext';
import { Badge } from './common/Badge';
import { Button } from './common/Button';
import { Card, CardHeader } from './common/Card';
import { EmptyState } from './common/EmptyState';
import { HorizontalScroller } from './common/HorizontalScroller';
import { usePairStore } from '../stores/pairStore';
import {
  subscribeToRegistrationRequests,
  useRegistrationRequestStore,
} from '../stores/registrationRequestStore';
import { useToastStore } from '../stores/toastStore';
import { RegistrationWindowEditor } from './RegistrationWindowEditor';
import { RegistrationContentEditor } from './RegistrationContentEditor';
import { useTournamentStore } from '../stores/tournamentStore';
import { formatStockholmDateTime } from '../utils/registrationWindow';
import type { Pair, RegistrationRequest } from '../types';
import { formatSkillLevel } from '../utils/formatters';
import { acceptTeamRequest, checkTeamPlacement, claimRequest, evaluateAutoAccept, releaseRequest } from '../utils/registrationAutoAccept';
import { isRegistrationStatus } from '../utils/registrationWindow';
import { PlayerContact } from './TeamContacts';
import { RequestPaymentControl } from './PairPayment';
import { requestPaymentStateOf, visibleRequestNote } from '../utils/payment';
import { formatSwedishMobile } from '../utils/swedishPhone';
import { requestIsTeamRegistration, soloCategoryId } from '../utils/registrationContacts';
import { PartnerMatchingPanel } from './PartnerMatchingPanel';
import { usePermissions } from '../hooks/usePermissions';
import { unpairedCountsByCategory, unpairedSolosIn } from '../utils/partnerPairing';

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
  /** Open on this view (deep link from a notification). */
  initialView?: 'requests' | 'partners';
}

function requestSort(a: RegistrationRequest, b: RegistrationRequest) {
  return a.createdAt.localeCompare(b.createdAt);
}

/** Category a request belongs to right now (a solo player an organizer moved follows the move). */
function requestCategoryId(request: RegistrationRequest) {
  return request.type === 'solo_registration' ? soloCategoryId(request) : request.tournamentId;
}

function requesterLabel(request: RegistrationRequest) {
  if (request.type === 'team_registration') {
    const parts = [
      request.requester.phone ? formatSwedishMobile(request.requester.phone) : '',
      request.requester.email || '',
    ].filter(Boolean);
    if (parts.length > 0) return parts.join(' · ');
  }
  return request.requester.email || request.requester.phone || request.requester.name;
}

export function RegistrationRequestsPanel({
  tournamentId,
  categories,
  canManageTeams,
  title = 'Pending Requests',
  publicRegistrationTournamentId,
  initialView,
}: RegistrationRequestsPanelProps) {
  const { appUser, user } = useAuth();
  const addPair = usePairStore((s) => s.addPair);
  const pairsRecord = usePairStore((s) => s.pairs);
  const tournamentsRecord = useTournamentStore((s) => s.tournaments);
  const rootTournament = useTournamentStore((s) => s.tournaments[publicRegistrationTournamentId || tournamentId]);
  const setPairCheckIn = usePairStore((s) => s.setPairCheckIn);
  const requestsRecord = useRegistrationRequestStore((s) => s.requests);
  const approveRegistrationRequest = useRegistrationRequestStore((s) => s.approveRegistrationRequest);
  const rejectRegistrationRequest = useRegistrationRequestStore((s) => s.rejectRegistrationRequest);
  const addToast = useToastStore((s) => s.addToast);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  // The filter follows the parent's active category tab until the organizer picks one.
  const [filterChoice, setFilterChoice] = useState<{ forTournament: string; value: string } | null>(null);
  const chosenFilter = filterChoice?.forTournament === tournamentId ? filterChoice.value : null;
  const setCategoryFilter = (value: string) => setFilterChoice({ forTournament: tournamentId, value });
  const [showWindow, setShowWindow] = useState(false);
  // Organizer filter: only people / teams that have not paid (also applies to the partner view).
  const [unpaidOnlyChoice, setUnpaidOnly] = useState(false);
  // Payment is admin / owner only: for everyone else the filter is off and its button is not rendered.
  const { canManagePayments } = usePermissions();
  const unpaidOnly = canManagePayments && unpaidOnlyChoice;
  // "Requests" (teams, check-ins) or "Looking for a partner" (solo players and team-up requests).
  const [view, setView] = useState<'requests' | 'partners'>(initialView ?? 'requests');
  const [appliedInitialView, setAppliedInitialView] = useState(initialView);
  if (initialView !== appliedInitialView) {
    setAppliedInitialView(initialView);
    if (initialView) setView(initialView);
  }
  // Category the organizer wants a pending team request approved into (defaults to the registrant's pick).
  const [targetByRequest, setTargetByRequest] = useState<Record<string, string>>({});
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
  // Every pending request is listed here, including solo players and team-up requests (shown as
  // "Looking for a partner"), so nothing an organizer has to act on is hidden behind a second view.
  const allPending = useMemo(
    () => Object.values(requestsRecord)
      .filter((request) => request.status === 'pending')
      .filter((request) => (categories
        ? categoryLabels.has(requestCategoryId(request))
        : requestCategoryId(request) === tournamentId))
      .sort(requestSort),
    [requestsRecord, tournamentId, categories, categoryLabels]
  );
  const countsByCategory = useMemo(() => {
    const counts = new Map<string, number>();
    allPending.forEach((request) => {
      const id = requestCategoryId(request);
      counts.set(id, (counts.get(id) || 0) + 1);
    });
    return counts;
  }, [allPending]);
  const categoryFilter = chosenFilter ?? tournamentId;
  const showAll = categoryFilter === '__all';
  const partnerCounts = useMemo(() => {
    return unpairedCountsByCategory(requestsRecord);
  }, [requestsRecord]);
  const partnerCategoryIds = categories ? categories.map((category) => category.id) : [tournamentId];
  const partnerTotal = partnerCategoryIds.reduce((sum, id) => sum + (partnerCounts.get(id) || 0), 0);
  const chipCounts = view === 'partners' ? partnerCounts : countsByCategory;
  // The list follows the active category tab until the organizer picks a chip. Players looking for
  // a partner are the exception: until a chip is picked they are listed whatever the tab, so a new
  // solo registration in another category can never hide behind the current tab.
  const inCategoryView = useMemo(
    () => (categories && !showAll
      ? allPending.filter((request) => requestCategoryId(request) === categoryFilter
        || (!chosenFilter && (request.type === 'solo_registration' || request.type === 'partner_interest')))
      : allPending),
    [allPending, categories, categoryFilter, showAll, chosenFilter]
  );
  const requests = useMemo(
    () => (unpaidOnly
      ? inCategoryView.filter((request) => request.type !== 'check_in' && requestPaymentStateOf(request) === 'unpaid')
      : inCategoryView),
    [inCategoryView, unpaidOnly]
  );
  // Everyone an organizer can chase for money in these categories: pending team requests,
  // people waiting for a partner (pending or accepted) and pending team-up requests.
  const unpaidCount = useMemo(() => {
    const ids = new Set(partnerCategoryIds);
    const people = new Map<string, RegistrationRequest>();
    unpairedSolosIn(requestsRecord, ids).forEach((request) => people.set(request.id, request));
    allPending.forEach((request) => {
      if (request.type === 'team_registration' || request.type === 'partner_interest') people.set(request.id, request);
    });
    return Array.from(people.values()).filter((request) => requestPaymentStateOf(request) === 'unpaid').length;
  // partnerCategoryIds is derived from props; its content is captured by categoryKey / tournamentId.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestsRecord, allPending, categoryKey, tournamentId]);

  if (!canManageTeams) return null;

  const resolvedBy = appUser?.uid || user?.uid || 'local-organizer';

  const approveRequest = async (request: RegistrationRequest) => {
    // Synchronous guard (shared with auto-accept): a double click or a concurrent
    // auto-accept must not add the team twice.
    if (!claimRequest(request.id)) return;
    setResolvingId(request.id);
    const finish = () => {
      releaseRequest(request.id);
      setResolvingId(null);
    };

    // Team requests can be approved into another category than the one the registrant picked.
    const targetId = request.type === 'team_registration'
      ? (targetByRequest[request.id] || request.tournamentId)
      : request.tournamentId;
    if (categories && !categoryLabels.has(targetId)) {
      addToast({ type: 'error', message: 'This category no longer exists' });
      finish();
      return;
    }

    if (request.type === 'team_registration') {
      const result = await acceptTeamRequest(request, resolvedBy, {
        // Read straight from the store so retries and other categories see current data.
        getPairs: () => usePairStore.getState().pairs,
        addPair,
        approveRequest: approveRegistrationRequest,
      }, targetId);
      finish();
      if (!result.ok) {
        addToast({
          type: 'error',
          message: result.teamAdded ? `${result.error} The team was added; press Approve again to finish.` : result.error,
        });
        return;
      }
      addToast({
        type: 'success',
        message: targetId !== request.tournamentId
          ? `"${request.teamName}" approved into ${categoryLabels.get(targetId) || 'the selected category'}`
          : `"${request.teamName}" approved`,
      });
      return;
    }

    // Solo players and team-up requests are handled in the "Looking for a partner" view.
    if (request.type !== 'check_in') {
      finish();
      return;
    }
    const targetPairs = Object.values(usePairStore.getState().pairs)
      .filter((pair) => pair.tournamentId === targetId && pair.isActive !== false);
    const pair = targetPairs.find((candidate) => candidate.id === request.pairId);
    if (!pair) {
      addToast({ type: 'error', message: 'Team no longer exists in this tournament' });
      finish();
      return;
    }
    setPairCheckIn(pair.id, true);

    const result = await approveRegistrationRequest(targetId, request.id, resolvedBy);
    finish();

    if (!result.ok) {
      addToast({ type: 'error', message: result.error });
      return;
    }

    addToast({ type: 'success', message: `"${request.teamName}" checked in` });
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
        subtitle={view === 'partners'
          ? `${partnerTotal} player${partnerTotal === 1 ? '' : 's'} looking for a partner`
          : `${requests.length} pending request${requests.length === 1 ? '' : 's'}`}
        action={
          <>
            <Button size="sm" variant="secondary" className="flex-1 sm:flex-none" onClick={copyPublicRegistrationLink}>
              <Copy size={16} /> Copy public form
            </Button>
            <Button size="sm" variant="secondary" className="flex-1 sm:flex-none" onClick={openPublicRegistrationLink}>
              <ExternalLink size={16} /> Open form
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
            className="inline-flex min-h-10 w-full items-center justify-start gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:border-primary-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:w-auto"
          >
            <CalendarClock size={16} className="shrink-0" aria-hidden="true" />
            {rootTournament.registrationDeadlineAt
              ? `Registration closes ${formatStockholmDateTime(rootTournament.registrationDeadlineAt)}`
              : 'Set registration window'}
          </button>
          {showWindow && (
            <div className="mt-3">
              <RegistrationWindowEditor tournamentId={rootTournament.id} />
              <div className="mt-4">
                <RegistrationContentEditor tournamentId={rootTournament.id} />
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 sm:inline-grid sm:grid-cols-[auto_auto]" role="group" aria-label="Request type">
        <button
          type="button"
          aria-pressed={view === 'requests'}
          onClick={() => setView('requests')}
          className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md px-2 text-center text-sm font-semibold leading-tight transition-colors sm:gap-2 sm:px-4 ${view === 'requests' ? 'bg-white text-primary-800 shadow-sm' : 'text-slate-600 hover:bg-white/60'}`}
        >
          <Inbox size={16} className="shrink-0" aria-hidden="true" /> Requests
          <span className="rounded-full bg-amber-100 px-1.5 text-[11px] tabular-nums text-amber-800">{allPending.length}</span>
        </button>
        <button
          type="button"
          aria-pressed={view === 'partners'}
          aria-label="Looking for a partner"
          onClick={() => setView('partners')}
          className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md px-2 text-center text-sm font-semibold leading-tight transition-colors sm:gap-2 sm:px-4 ${view === 'partners' ? 'bg-white text-primary-800 shadow-sm' : 'text-slate-600 hover:bg-white/60'}`}
        >
          <Handshake size={16} className="shrink-0" aria-hidden="true" /> <span className="sm:hidden" aria-hidden="true">Partners</span><span className="hidden sm:inline">Looking for a partner</span>
          <span className="rounded-full bg-amber-100 px-1.5 text-[11px] tabular-nums text-amber-800" data-testid="partner-tab-count">{partnerTotal}</span>
        </button>
      </div>

      {canManagePayments && (
      <div className="mb-4">
        <button
          type="button"
          aria-pressed={unpaidOnly}
          onClick={() => setUnpaidOnly((value) => !value)}
          className={`inline-flex min-h-11 items-center gap-2 rounded-lg border px-4 text-sm font-semibold transition-colors ${
            unpaidOnly ? 'border-red-600 bg-red-600 text-white' : 'border-red-200 bg-white text-red-800 hover:bg-red-50'
          }`}
        >
          <Banknote size={14} /> Unpaid only
          <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${unpaidOnly ? 'bg-white/20' : 'bg-red-50'}`} data-testid="unpaid-only-count">{unpaidCount}</span>
        </button>
      </div>
      )}

      {categories && categories.length > 1 && (
        <HorizontalScroller className="mb-4" innerClassName="flex gap-2 py-0.5 sm:flex-wrap" label="Filter requests by category">
          {[{ id: '__all', label: 'All categories', count: view === 'partners' ? partnerTotal : allPending.length }, ...categories.map((category) => ({
            id: category.id,
            label: category.label,
            count: chipCounts.get(category.id) || 0,
          }))].map((option) => {
            const active = categoryFilter === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => setCategoryFilter(option.id)}
                className={`inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                  active
                    ? 'border-primary-600 bg-primary-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-primary-300'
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
        </HorizontalScroller>
      )}

      {view === 'partners' ? (
        <PartnerMatchingPanel
          tournamentId={tournamentId}
          categories={categories}
          categoryFilter={categoryFilter}
          resolvedBy={resolvedBy}
          unpaidOnly={unpaidOnly}
        />
      ) : requests.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="No pending requests"
          description="Share the public form above. New registrations, players looking for a partner and check-ins appear here."
        />
      ) : (
        <div className="space-y-3">
          {requests.map((request) => {
            if (request.type === 'solo_registration' || request.type === 'partner_interest') {
              const categoryId = requestCategoryId(request);
              const personName = request.type === 'solo_registration' ? request.player1.name : request.requester.name;
              const target = request.type === 'partner_interest' ? requestsRecord[request.targetSoloId] : undefined;
              return (
                <div key={request.id} className="rounded-lg border border-amber-200 bg-amber-50/40 p-4" data-testid="pending-partner-request">
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="warning"><Handshake size={12} /> Looking for a partner — waiting</Badge>
                        {categoryLabels.get(categoryId) && <Badge variant="default">{categoryLabels.get(categoryId)}</Badge>}
                      </div>
                      <RequestPaymentControl request={request} name={personName} />
                      <h3 className="mt-2 break-words text-base font-bold leading-snug text-slate-950">
                        {request.type === 'solo_registration'
                          ? personName
                          : `${personName} wants to team up with ${target && target.type === 'solo_registration' ? target.player1.name : 'a listed player'}`}
                      </h3>
                      <p className="mt-1 text-sm text-slate-600">
                        {request.type === 'solo_registration'
                          ? 'Registered without a partner. Accept, pair or remove them under Looking for a partner.'
                          : 'Team-up request. Approve and pair, or reject it under Looking for a partner.'}
                      </p>
                      <p className="mt-1 break-words text-sm text-slate-500">{requesterLabel(request)}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button variant="secondary" className="w-full md:w-auto" onClick={() => { setCategoryFilter(categories ? categoryId : tournamentId); setView('partners'); }}>
                        <Handshake size={16} /> Open
                      </Button>
                    </div>
                  </div>
                </div>
              );
            }
            const isTeam = requestIsTeamRegistration(request);
            const targetId = isTeam ? (targetByRequest[request.id] || request.tournamentId) : request.tournamentId;
            const categoryOptions = isTeam && categories
              ? categories.filter((category) => category.id === request.tournamentId
                || isRegistrationStatus(tournamentsRecord[category.id]?.status ?? 'setup'))
              : [];
            const placementProblem = isTeam && targetId !== request.tournamentId
              ? checkTeamPlacement(request, targetId, pairsRecord)
              : null;
            const decision = isTeam && targetId === request.tournamentId
              ? evaluateAutoAccept(request, { tournaments: tournamentsRecord, pairs: pairsRecord, requests: requestsRecord })
              : null;
            const skipReason = decision && decision.action === 'skip' && decision.code !== 'disabled' ? decision.reason : null;
            return (
              <div key={request.id} className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={isTeam ? 'info' : 'success'}>
                        {isTeam ? (<><UserPlus size={12} /> Registration</>) : (<><ClipboardCheck size={12} /> Check-in</>)}
                      </Badge>
                      {categories && categoryLabels.get(request.tournamentId) && (
                        <Badge variant="default">{categoryLabels.get(request.tournamentId)}</Badge>
                      )}
                      {isTeam && request.skillLevel && (
                        <Badge variant="warning">{formatSkillLevel(request.skillLevel)}</Badge>
                      )}
                    </div>
                    {isTeam && <RequestPaymentControl request={request} name={request.teamName} />}
                    <h3 title={request.teamName} className="mt-2 break-words text-base font-bold leading-snug text-slate-950">{request.teamName}</h3>
                    {isTeam ? (
                      <div className="mt-2">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <PlayerContact
                            label="Player 1"
                            name={request.player1.name}
                            phone={request.player1.phone || request.requester.phone}
                            email={request.player1.email || request.requester.email}
                          />
                          <PlayerContact
                            label="Player 2"
                            name={request.player2.name}
                            phone={request.player2.phone}
                            email={request.player2.email}
                          />
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="mt-1 text-sm text-slate-600">Captain check-in requested</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {request.requester.name} · {requesterLabel(request)}
                        </p>
                      </>
                    )}
                    {visibleRequestNote(request) && (
                      <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
                        {visibleRequestNote(request)}
                      </p>
                    )}
                    {isTeam && categoryOptions.length > 1 && (
                      <div className="mt-3 max-w-sm">
                        <label htmlFor={`category-${request.id}`} className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <FolderInput size={13} /> Approve into category
                        </label>
                        <select
                          id={`category-${request.id}`}
                          aria-label={`Category for ${request.teamName}`}
                          value={targetId}
                          onChange={(event) => setTargetByRequest((prev) => ({ ...prev, [request.id]: event.target.value }))}
                          className="min-h-11 w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-950 sm:text-sm outline-none transition-colors hover:border-primary-300 focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
                        >
                          {categoryOptions.map((category) => (
                            <option key={category.id} value={category.id}>
                              {category.label}{category.id === request.tournamentId ? ' (requested)' : ''}
                            </option>
                          ))}
                        </select>
                        {targetId !== request.tournamentId && (
                          <p className="mt-1 text-xs text-slate-500">
                            Registrant asked for {categoryLabels.get(request.tournamentId)}. The original choice is kept on the team.
                          </p>
                        )}
                      </div>
                    )}
                    {(placementProblem || skipReason) && (
                      <p role="status" className="mt-2 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                        <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                        <span>
                          {placementProblem
                            ? `Cannot add to ${categoryLabels.get(targetId) || 'this category'}: ${placementProblem}`
                            : `Not added automatically: ${skipReason}`}
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="grid shrink-0 grid-cols-2 gap-2 md:flex">
                    <Button
                      variant="success"
                      loading={resolvingId === request.id}
                      disabled={!!placementProblem}
                      onClick={() => approveRequest(request)}
                    >
                      <Check size={16} /> Approve
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={resolvingId === request.id}
                      onClick={() => rejectRequest(request)}
                    >
                      <X size={16} /> Reject
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
