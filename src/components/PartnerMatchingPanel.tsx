import { useMemo, useState } from 'react';
import { AlertTriangle, Check, FolderInput, Handshake, Inbox, Link2, UserMinus, X } from 'lucide-react';
import { Badge } from './common/Badge';
import { Button } from './common/Button';
import { EmptyState } from './common/EmptyState';
import { PlayerContact } from './TeamContacts';
import { usePairStore } from '../stores/pairStore';
import { useRegistrationRequestStore } from '../stores/registrationRequestStore';
import { useToastStore } from '../stores/toastStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { isCategoryOpenForRegistration } from '../utils/registrationCategories';
import type { PartnerInterestRequest, SoloRegistrationRequest } from '../types/registrationRequest';
import {
  DUPLICATE_CONTACT_MESSAGE,
  pairContacts,
  personRequestContacts,
  requestIsPartnerInterest,
  sharedContact,
  soloCategoryId,
} from '../utils/registrationContacts';
import {
  checkSoloPlacement,
  evaluatePairUp,
  pairUpRequests,
  unpairedSolosIn,
  type PairUpDeps,
} from '../utils/partnerPairing';
import { RequestPaymentControl } from './PairPayment';
import { PAYMENT_LABELS, requestPaymentStateOf } from '../utils/payment';
import { usePermissions } from '../hooks/usePermissions';

/**
 * Organizer-only: players who registered without a partner, plus visitors asking to team up
 * with them. Contact details are shown here (editor+ only, the panel is only mounted behind
 * canManageTeams) and never published.
 */

export interface PartnerMatchingCategory { id: string; label: string }

interface PartnerMatchingPanelProps {
  /** The category tournament shown by default (used when `categories` is not given). */
  tournamentId: string;
  categories?: PartnerMatchingCategory[];
  /** '__all' or a category id. */
  categoryFilter: string;
  resolvedBy: string;
  /** Organizer filter: only people who have not paid. */
  unpaidOnly?: boolean;
}

const SELECT_CLASS = 'min-h-11 min-w-0 flex-1 cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm text-slate-950 outline-none transition-colors hover:border-primary-300 focus:border-primary-500 focus:ring-2 focus:ring-primary-100';

export function PartnerMatchingPanel({ tournamentId, categories, categoryFilter, resolvedBy, unpaidOnly: unpaidOnlyRequested = false }: PartnerMatchingPanelProps) {
  // Payment is admin / owner only: editors never see payment states, the filter or the controls.
  const { canManagePayments } = usePermissions();
  const unpaidOnly = canManagePayments && unpaidOnlyRequested;
  const requests = useRegistrationRequestStore((s) => s.requests);
  const pairs = usePairStore((s) => s.pairs);
  const tournaments = useTournamentStore((s) => s.tournaments);
  const addToast = useToastStore((s) => s.addToast);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pairWith, setPairWith] = useState<Record<string, string>>({});
  const [moveTo, setMoveTo] = useState<Record<string, string>>({});
  const [removing, setRemoving] = useState<string | null>(null);
  const [removeReason, setRemoveReason] = useState('');

  const categoryList = useMemo<PartnerMatchingCategory[]>(
    () => categories && categories.length > 0
      ? categories
      : [{ id: tournamentId, label: tournaments[tournamentId]?.categoryLabel || tournaments[tournamentId]?.name || 'Category' }],
    [categories, tournamentId, tournaments]
  );
  const labels = useMemo(() => new Map(categoryList.map((category) => [category.id, category.label])), [categoryList]);
  const scope = useMemo(() => {
    if (categoryFilter === '__all' || !labels.has(categoryFilter)) return new Set(categoryList.map((category) => category.id));
    return new Set([categoryFilter]);
  }, [categoryFilter, categoryList, labels]);

  // Every solo player stays a pairing candidate; "unpaid only" just hides the paid ones from the list.
  const allSolos = useMemo(() => unpairedSolosIn(requests, scope), [requests, scope]);
  const solos = useMemo(
    () => (unpaidOnly ? allSolos.filter((solo) => requestPaymentStateOf(solo) === 'unpaid') : allSolos),
    [allSolos, unpaidOnly]
  );
  const interests = useMemo(
    () => Object.values(requests)
      .filter((request): request is PartnerInterestRequest => requestIsPartnerInterest(request) && request.status === 'pending')
      .filter((request) => scope.has(request.tournamentId))
      .filter((request) => !unpaidOnly || requestPaymentStateOf(request) === 'unpaid')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [requests, scope, unpaidOnly]
  );
  const groups = useMemo(() => categoryList
    .filter((category) => scope.has(category.id))
    .map((category) => ({
      ...category,
      solos: solos.filter((solo) => soloCategoryId(solo) === category.id),
      candidates: allSolos.filter((solo) => soloCategoryId(solo) === category.id),
    }))
    .filter((group) => group.solos.length > 0), [categoryList, scope, solos, allSolos]);

  const store = useRegistrationRequestStore;
  const deps: PairUpDeps = {
    getPairs: () => usePairStore.getState().pairs,
    getRequests: () => store.getState().requests,
    getTournaments: () => useTournamentStore.getState().tournaments,
    addPair: (input) => usePairStore.getState().addPair(input),
    markPaired: (tid, rid, pairId, by) => store.getState().markRequestPaired(tid, rid, pairId, by),
    rejectRequest: (tid, rid, by, reason) => store.getState().rejectRegistrationRequest(tid, rid, by, reason),
  };

  const runPairUp = async (firstId: string, secondId: string, busyKey: string) => {
    if (busyId) return;
    setBusyId(busyKey);
    const result = await pairUpRequests(firstId, secondId, resolvedBy, deps);
    setBusyId(null);
    if (!result.ok) {
      addToast({ type: 'error', message: result.error });
      return;
    }
    setPairWith((prev) => {
      const { [firstId]: _a, [secondId]: _b, ...rest } = prev;
      void _a; void _b;
      return rest;
    });
    addToast({ type: 'success', message: `"${result.teamName}" paired and added as a team` });
  };

  const acceptSolo = async (solo: SoloRegistrationRequest) => {
    if (busyId) return;
    setBusyId(solo.id);
    const result = await store.getState().approveRegistrationRequest(solo.tournamentId, solo.id, resolvedBy);
    setBusyId(null);
    addToast(result.ok
      ? { type: 'success', message: `${solo.player1.name} is now on the waiting list` }
      : { type: 'error', message: result.error });
  };

  const removeSolo = async (solo: SoloRegistrationRequest) => {
    if (busyId) return;
    setBusyId(solo.id);
    const result = await store.getState().rejectRegistrationRequest(
      solo.tournamentId,
      solo.id,
      resolvedBy,
      removeReason.trim() || 'Removed from the waiting list'
    );
    setBusyId(null);
    if (!result.ok) {
      addToast({ type: 'error', message: result.error });
      return;
    }
    setRemoving(null);
    setRemoveReason('');
    addToast({ type: 'success', message: `${solo.player1.name} removed from the waiting list` });
  };

  const moveSolo = async (solo: SoloRegistrationRequest, targetId: string) => {
    if (busyId) return;
    const problem = checkSoloPlacement(solo, targetId, { tournaments, pairs, requests });
    if (problem) {
      addToast({ type: 'error', message: problem });
      return;
    }
    setBusyId(solo.id);
    const result = await store.getState().moveSoloToCategory(solo.tournamentId, solo.id, targetId);
    setBusyId(null);
    if (!result.ok) {
      addToast({ type: 'error', message: result.error });
      return;
    }
    setMoveTo((prev) => {
      const { [solo.id]: _moved, ...rest } = prev;
      void _moved;
      return rest;
    });
    addToast({ type: 'success', message: `${solo.player1.name} moved to ${labels.get(targetId) || 'the selected category'}` });
  };

  const rejectInterest = async (interest: PartnerInterestRequest) => {
    if (busyId) return;
    setBusyId(interest.id);
    const result = await store.getState().rejectRegistrationRequest(interest.tournamentId, interest.id, resolvedBy, 'Rejected by organizer');
    setBusyId(null);
    addToast(result.ok
      ? { type: 'success', message: `Request from ${interest.requester.name} rejected` }
      : { type: 'error', message: result.error });
  };

  const inTeamProblem = (solo: SoloRegistrationRequest): string | null => {
    const contacts = personRequestContacts(solo);
    const categoryId = soloCategoryId(solo);
    for (const pair of Object.values(pairs)) {
      if (pair.tournamentId !== categoryId || pair.isActive === false) continue;
      const shared = sharedContact(contacts, pairContacts(pair));
      if (shared) return `${DUPLICATE_CONTACT_MESSAGE[shared]} Matches team "${pair.teamName}".`;
    }
    return null;
  };

  if (groups.length === 0 && interests.length === 0) {
    return (
      <EmptyState
        icon={Handshake}
        title={unpaidOnly ? 'Nobody unpaid here' : 'No players looking for a partner'}
        description={unpaidOnly
          ? 'Everyone looking for a partner has paid or reported paying. Switch off Unpaid only to see them.'
          : "People who choose I don't have a partner yet on the public form appear here, ready to be paired."}
      />
    );
  }

  return (
    <div className="space-y-6" data-testid="partner-matching">
      {interests.length > 0 && (
        <section aria-labelledby="partner-interest-title" className="space-y-3">
          <h4 id="partner-interest-title" className="text-sm font-bold text-slate-950">
            Team-up requests ({interests.length})
          </h4>
          {interests.map((interest) => {
            const target = requests[interest.targetSoloId];
            const targetSolo = target && target.type === 'solo_registration' ? target : undefined;
            const decision = evaluatePairUp(targetSolo, interest, { tournaments, pairs });
            const stale = !targetSolo || !!targetSolo.pairedPairId || targetSolo.status === 'rejected';
            const targetName = targetSolo?.player1.name || 'a player who is no longer listed';
            return (
              <div key={interest.id} className="rounded-lg border border-slate-200 bg-white p-4" data-testid="partner-interest">
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="info"><Link2 size={12} /> Team-up request</Badge>
                      {labels.get(interest.tournamentId) && <Badge variant="default">{labels.get(interest.tournamentId)}</Badge>}
                    </div>
                    <RequestPaymentControl request={interest} name={interest.requester.name} />
                    <h5 className="mt-2 break-words text-base font-bold leading-snug text-slate-950">
                      {interest.requester.name} wants to team up with {targetName}
                    </h5>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <PlayerContact label="Requester" name={interest.requester.name} phone={interest.requester.phone} email={interest.requester.email} />
                      {targetSolo && (
                        <PlayerContact
                          label="Listed player"
                          name={targetSolo.player1.name}
                          phone={targetSolo.player1.phone || targetSolo.requester.phone}
                          email={targetSolo.player1.email || targetSolo.requester.email}
                        />
                      )}
                    </div>
                    {!decision.ok && (
                      <p role="status" className="mt-2 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                        <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                        <span>{stale ? `${targetName} is no longer waiting for a partner. Reject this request.` : decision.error}</span>
                      </p>
                    )}
                  </div>
                  <div className="grid shrink-0 grid-cols-2 gap-2 md:flex">
                    <Button
                      variant="success"
                      loading={busyId === interest.id}
                      disabled={!decision.ok || !!busyId}
                      onClick={() => runPairUp(interest.targetSoloId, interest.id, interest.id)}
                    >
                      <Check size={16} /> Approve and pair
                    </Button>
                    <Button variant="secondary" disabled={!!busyId} onClick={() => rejectInterest(interest)}>
                      <X size={16} /> Reject
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {groups.map((group) => (
        <section key={group.id} aria-label={`Players looking for a partner in ${group.label}`} className="space-y-3">
          <h4 className="flex items-center gap-2 text-sm font-bold text-slate-950">
            {group.label}
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-amber-800" data-testid="unpaired-count">
              {group.solos.length}
            </span>
          </h4>
          {group.solos.map((solo) => {
            const others = group.candidates.filter((other) => other.id !== solo.id);
            const chosen = pairWith[solo.id] && others.some((other) => other.id === pairWith[solo.id]) ? pairWith[solo.id] : '';
            const partner = others.find((other) => other.id === chosen);
            const teamProblem = inTeamProblem(solo);
            const pairDecision = partner ? evaluatePairUp(solo, partner, { tournaments, pairs }) : null;
            const otherCategories = categoryList.filter((category) => category.id !== soloCategoryId(solo));
            const target = moveTo[solo.id] && otherCategories.some((c) => c.id === moveTo[solo.id]) ? moveTo[solo.id] : '';
            const listed = solo.status === 'approved' && solo.publicConsent === true && !solo.pairedPairId
              && !!tournaments[soloCategoryId(solo)] && isCategoryOpenForRegistration(tournaments[soloCategoryId(solo)], tournaments, Date.now());
            return (
              <div key={solo.id} className="rounded-lg border border-slate-200 bg-white p-4" data-testid="unpaired-player">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={solo.status === 'pending' ? 'warning' : 'info'}>
                    {solo.status === 'pending' ? 'New, not yet accepted' : 'Waiting for a partner'}
                  </Badge>
                  <Badge variant={listed ? 'success' : 'default'}>{listed ? 'Listed publicly' : 'Not on the public list'}</Badge>
                  {solo.tournamentId !== soloCategoryId(solo) && (
                    <Badge variant="default">Moved from {labels.get(solo.tournamentId) || 'another category'}</Badge>
                  )}
                </div>
                <RequestPaymentControl request={solo} name={solo.player1.name} />
                <h5 title={solo.player1.name} className="mt-2 break-words text-base font-bold leading-snug text-slate-950">{solo.player1.name}</h5>
                <div className="mt-2 max-w-md">
                  <PlayerContact
                    label="Player"
                    name={solo.player1.name}
                    phone={solo.player1.phone || solo.requester.phone}
                    email={solo.player1.email || solo.requester.email}
                  />
                </div>
                {solo.publicNote && (
                  <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">Note: {solo.publicNote}</p>
                )}
                {teamProblem && (
                  <p role="status" className="mt-2 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                    <span>Already in a team. {teamProblem} Remove this player from the waiting list.</span>
                  </p>
                )}

                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <div>
                    <label htmlFor={`pair-with-${solo.id}`} className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-700">
                      <Handshake size={16} /> Pair with
                    </label>
                    <div className="flex gap-2">
                      <select
                        id={`pair-with-${solo.id}`}
                        aria-label={`Pair ${solo.player1.name} with`}
                        value={chosen}
                        disabled={others.length === 0}
                        onChange={(event) => setPairWith((prev) => ({ ...prev, [solo.id]: event.target.value }))}
                        className={SELECT_CLASS}
                      >
                        <option value="">{others.length === 0 ? 'No other players waiting' : 'Choose a player'}</option>
                        {others.map((other) => (
                          <option key={other.id} value={other.id}>
                            {canManagePayments ? `${other.player1.name} (${PAYMENT_LABELS[requestPaymentStateOf(other)]})` : other.player1.name}
                          </option>
                        ))}
                      </select>
                      <Button
                        variant="success"
                        aria-label={`Pair up ${solo.player1.name}`}
                        loading={busyId === `${solo.id}+${chosen}`}
                        disabled={!partner || !!teamProblem || !pairDecision?.ok || !!busyId}
                        onClick={() => partner && runPairUp(solo.id, partner.id, `${solo.id}+${chosen}`)}
                      >
                        <Check size={16} /> Pair up
                      </Button>
                    </div>
                    {partner && canManagePayments && (
                      <p className="mt-1 text-xs font-semibold text-slate-700" data-testid="pair-payment-preview">
                        {solo.player1.name}: {PAYMENT_LABELS[requestPaymentStateOf(solo)]} · {partner.player1.name}: {PAYMENT_LABELS[requestPaymentStateOf(partner)]}
                        {' '}
                        <span className="font-normal text-slate-500">
                          (team starts {requestPaymentStateOf(solo) === 'paid' && requestPaymentStateOf(partner) === 'paid' ? 'Paid' : requestPaymentStateOf(solo) !== 'unpaid' && requestPaymentStateOf(partner) !== 'unpaid' ? 'Reported paid' : 'Unpaid'}; paid only if both paid)
                        </span>
                      </p>
                    )}
                    {pairDecision && !pairDecision.ok && (
                      <p role="status" className="mt-1 text-xs text-amber-800">{pairDecision.error}</p>
                    )}
                  </div>
                  {otherCategories.length > 0 && (
                    <div>
                      <label htmlFor={`move-${solo.id}`} className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-700">
                        <FolderInput size={16} /> Move to another category
                      </label>
                      <div className="flex gap-2">
                        <select
                          id={`move-${solo.id}`}
                          aria-label={`Category for ${solo.player1.name}`}
                          value={target}
                          onChange={(event) => setMoveTo((prev) => ({ ...prev, [solo.id]: event.target.value }))}
                          className={SELECT_CLASS}
                        >
                          <option value="">Choose a category</option>
                          {otherCategories.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
                        </select>
                        <Button
                          variant="secondary"
                          aria-label={`Move ${solo.player1.name}`}
                          disabled={!target || !!busyId}
                          onClick={() => moveSolo(solo, target)}
                        >
                          Move
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-3 grid gap-2 sm:flex sm:flex-wrap">
                  {solo.status === 'pending' && (
                    <Button variant="success" loading={busyId === solo.id} disabled={!!busyId} onClick={() => acceptSolo(solo)}>
                      <Inbox size={16} /> Accept to waiting list
                    </Button>
                  )}
                  {removing === solo.id ? (
                    <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        aria-label={`Reason for removing ${solo.player1.name}`}
                        value={removeReason}
                        onChange={(event) => setRemoveReason(event.target.value)}
                        placeholder="Reason (optional)"
                        className="min-h-11 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-base outline-none sm:text-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
                      />
                      <Button variant="danger" loading={busyId === solo.id} disabled={!!busyId} onClick={() => removeSolo(solo)}>
                        <UserMinus size={16} /> Confirm removal
                      </Button>
                      <Button variant="ghost" onClick={() => { setRemoving(null); setRemoveReason(''); }}>Cancel</Button>
                    </div>
                  ) : (
                    <Button variant="ghost" disabled={!!busyId} onClick={() => { setRemoving(solo.id); setRemoveReason(''); }}>
                      <UserMinus size={16} /> Remove from waiting list
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
