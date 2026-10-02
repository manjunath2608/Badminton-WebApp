import { FormEvent, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ClipboardCheck, Clock3, Lock, Search, Send, ShieldCheck, Trophy, UserPlus } from 'lucide-react';
import { Card, CardHeader } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { Select } from '../components/common/Select';
import { Badge } from '../components/common/Badge';
import { EmptyState } from '../components/common/EmptyState';
import { RegistrationBanner } from '../components/RegistrationBanner';
import { useRegistrationWindow } from '../hooks/useRegistrationWindow';
import { isRegistrationStatus, registrationRejectionMessage } from '../utils/registrationWindow';
import { usePairStore } from '../stores/pairStore';
import { useRegistrationRequestStore } from '../stores/registrationRequestStore';
import { useTournamentStore } from '../stores/tournamentStore';
import type { Pair, SkillLevel, Tournament } from '../types';
import { formatSkillLevel } from '../utils/formatters';
import { getActivePairsForTournament, normalizePlayerName } from '../utils/pairs';

type PortalMode = 'register' | 'check_in';

interface FormErrors {
  [key: string]: string;
}

interface LastSubmission {
  id: string;
  type: PortalMode;
  teamName: string;
}

const skillOptions = [
  { value: '', label: 'Not sure' },
  { value: 'beginner', label: formatSkillLevel('beginner') },
  { value: 'intermediate', label: formatSkillLevel('intermediate') },
  { value: 'advanced', label: formatSkillLevel('advanced') },
];

function fieldClassName() {
  return 'grid gap-3 sm:grid-cols-2';
}

function tournamentLabel(tournament: Tournament) {
  return tournament.categoryLabel || tournament.name;
}

function getRegistrationTargets(root: Tournament | undefined, tournaments: Record<string, Tournament>) {
  if (!root) return [];
  if (root.parentTournamentId) return [root];

  const childIds = new Set([
    ...(root.childTournamentIds || []),
    ...Object.values(tournaments)
      .filter((candidate) => candidate.parentTournamentId === root.id)
      .map((candidate) => candidate.id),
  ]);

  const children = Array.from(childIds)
    .map((id) => tournaments[id])
    .filter((candidate): candidate is Tournament => !!candidate)
    // Skip categories the organizer has since deactivated or removed.
    .filter((candidate) => {
      if (!candidate.categoryId || !root.tournyStyleCategories?.length) return true;
      const category = root.tournyStyleCategories.find((entry) => entry.id === candidate.categoryId);
      return !!category && category.isActive !== false;
    })
    .sort((a, b) => tournamentLabel(a).localeCompare(tournamentLabel(b)));

  return children.length > 0 ? children : [root];
}

function hasCaptainContact(email: string, phone: string) {
  return !!email.trim() || !!phone.trim();
}

function requestReference(id: string) {
  return id.slice(0, 8).toUpperCase();
}

function normalizeEmail(value?: string) {
  return value?.trim().toLowerCase() || '';
}

export function PublicRegistrationPage() {
  const { id } = useParams<{ id: string }>();
  const tournaments = useTournamentStore((s) => s.tournaments);
  const pairsRecord = usePairStore((s) => s.pairs);
  const requestsRecord = useRegistrationRequestStore((s) => s.requests);
  const submitTeamRegistrationRequest = useRegistrationRequestStore((s) => s.submitTeamRegistrationRequest);
  const submitCheckInRequest = useRegistrationRequestStore((s) => s.submitCheckInRequest);
  const rootTournament = id ? tournaments[id] : undefined;
  const targets = useMemo(() => getRegistrationTargets(rootTournament, tournaments), [rootTournament, tournaments]);
  const defaultTarget = targets.find((tournament) => isRegistrationStatus(tournament.status)) || targets[0];
  const [selectedTournamentId, setSelectedTournamentId] = useState(() => defaultTarget?.id || '');
  const resolvedSelectedTournamentId = targets.some((tournament) => tournament.id === selectedTournamentId)
    ? selectedTournamentId
    : defaultTarget?.id || '';
  const targetTournament = targets.find((tournament) => tournament.id === resolvedSelectedTournamentId) || targets[0];
  const registrationWindow = useRegistrationWindow(targetTournament);
  const targetTournamentId = targetTournament?.id || '';
  const pairs = useMemo<Pair[]>(
    () => getActivePairsForTournament(pairsRecord, targetTournamentId),
    [pairsRecord, targetTournamentId]
  );
  const [mode, setMode] = useState<PortalMode>('register');
  const [teamName, setTeamName] = useState('');
  const [player1Name, setPlayer1Name] = useState('');
  const [player1Phone, setPlayer1Phone] = useState('');
  const [player1Email, setPlayer1Email] = useState('');
  const [player2Name, setPlayer2Name] = useState('');
  const [player2Phone, setPlayer2Phone] = useState('');
  const [player2Email, setPlayer2Email] = useState('');
  const [skillLevel, setSkillLevel] = useState<SkillLevel | ''>('');
  const [captainName, setCaptainName] = useState('');
  const [captainEmail, setCaptainEmail] = useState('');
  const [captainPhone, setCaptainPhone] = useState('');
  const [registrationNote, setRegistrationNote] = useState('');
  const [pairId, setPairId] = useState('');
  const [checkInCaptainName, setCheckInCaptainName] = useState('');
  const [checkInCaptainEmail, setCheckInCaptainEmail] = useState('');
  const [checkInCaptainPhone, setCheckInCaptainPhone] = useState('');
  const [checkInNote, setCheckInNote] = useState('');
  const [checkInSearch, setCheckInSearch] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [lastSubmission, setLastSubmission] = useState<LastSubmission | null>(null);

  const localRequests = useMemo(() => (
    Object.values(requestsRecord)
      .filter((request) => request.tournamentId === targetTournamentId)
  ), [requestsRecord, targetTournamentId]);
  const localPendingRequests = localRequests.filter((request) => request.status === 'pending');
  const selectedPair = pairs.find((pair) => pair.id === pairId);
  const selectedPairPendingCheckIn = !!selectedPair && localPendingRequests.some((request) => (
    request.type === 'check_in' && request.pairId === selectedPair.id
  ));
  const filteredPairs = useMemo(() => {
    const query = checkInSearch.trim().toLowerCase();
    if (!query) return pairs;
    return pairs.filter((pair) => pair.teamName.toLowerCase().includes(query));
  }, [checkInSearch, pairs]);

  if (!rootTournament || !targetTournament) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-10 dark:bg-slate-950">
        <div className="mx-auto max-w-3xl">
          <EmptyState
            title="Registration link unavailable"
            description="The tournament snapshot for this public link is not available yet."
            icon={AlertCircle}
          />
        </div>
      </div>
    );
  }

  const registrationOpen = registrationWindow?.phase === 'open';
  const registrationClosedMessage = registrationWindow ? registrationRejectionMessage(registrationWindow) : null;
  const checkedInPairs = pairs.filter((pair) => pair.checkedIn).length;
  const targetOptions = targets.map((tournament) => ({
    value: tournament.id,
    label: isRegistrationStatus(tournament.status) ? tournamentLabel(tournament) : `${tournamentLabel(tournament)} (closed)`,
  }));

  const validateRegistration = () => {
    const nextErrors: FormErrors = {};
    if (!teamName.trim()) nextErrors.teamName = 'Team name is required';
    if (!player1Name.trim()) nextErrors.player1Name = 'Player 1 name is required';
    if (!player2Name.trim()) nextErrors.player2Name = 'Player 2 name is required';
    if (player1Name.trim() && player2Name.trim() && normalizePlayerName(player1Name) === normalizePlayerName(player2Name)) {
      nextErrors.player2Name = 'Player 2 must be a different player';
    }
    if (teamName.trim() && pairs.some((pair) => pair.teamName.toLowerCase() === teamName.trim().toLowerCase())) {
      nextErrors.teamName = 'This team is already registered';
    }
    if (teamName.trim() && localPendingRequests.some((request) => (
      request.type === 'team_registration' && request.teamName.toLowerCase() === teamName.trim().toLowerCase()
    ))) {
      nextErrors.teamName = 'A request for this team is already pending from this device';
    }
    if (!captainName.trim()) nextErrors.captainName = 'Captain name is required';
    if (!hasCaptainContact(captainEmail, captainPhone)) nextErrors.captainEmail = 'Email or phone is required';
    return nextErrors;
  };

  const validateCheckIn = () => {
    const nextErrors: FormErrors = {};
    if (!pairId) nextErrors.pairId = 'Choose your team';
    if (!checkInCaptainName.trim()) nextErrors.checkInCaptainName = 'Captain name is required';
    if (!hasCaptainContact(checkInCaptainEmail, checkInCaptainPhone)) {
      nextErrors.checkInCaptainEmail = 'Email or phone is required';
    }
    if (selectedPair?.checkedIn) nextErrors.pairId = 'This team is already checked in';
    if (selectedPairPendingCheckIn) nextErrors.pairId = 'A check-in request is already pending from this device';
    return nextErrors;
  };

  const hasExistingRegistrationForSamePlayers = () => {
    const submittedNames = [player1Name, player2Name]
      .map((name) => normalizePlayerName(name))
      .filter(Boolean);
    const submittedEmails = [captainEmail, player1Email, player2Email]
      .map(normalizeEmail)
      .filter(Boolean);

    return localRequests.some((request) => {
      if (request.type !== 'team_registration') return false;
      if (request.status !== 'pending' && request.status !== 'approved') return false;

      const existingNames = [request.player1.name, request.player2.name]
        .map((name) => normalizePlayerName(name))
        .filter(Boolean);
      const existingEmails = [request.requester.email, request.player1.email, request.player2.email]
        .map(normalizeEmail)
        .filter(Boolean);

      return existingNames.some((name) => submittedNames.includes(name))
        || existingEmails.some((email) => submittedEmails.includes(email));
    });
  };

  const handleRegistrationSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    if (!registrationOpen) {
      setMessage({ type: 'error', text: registrationClosedMessage || 'Registration is closed.' });
      return;
    }
    const nextErrors = validateRegistration();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    if (hasExistingRegistrationForSamePlayers()) {
      setErrors({});
      setMessage({ type: 'error', text: 'You have already registered — the organizer will review your request.' });
      return;
    }

    setErrors({});
    setIsSubmitting(true);
    const result = await submitTeamRegistrationRequest({
      tournamentId: targetTournamentId,
      teamName,
      player1: { name: player1Name, phone: player1Phone, email: player1Email },
      player2: { name: player2Name, phone: player2Phone, email: player2Email },
      requester: { name: captainName, email: captainEmail, phone: captainPhone },
      ...(skillLevel ? { skillLevel } : {}),
      note: registrationNote,
    });
    setIsSubmitting(false);

    if (!result.ok) {
      setMessage({ type: 'error', text: result.error });
      return;
    }

    setMessage({ type: 'success', text: `Registration request submitted for organizer approval. Reference ${requestReference(result.id)}.` });
    setLastSubmission({ id: result.id, type: 'register', teamName: teamName.trim() });
    setTeamName('');
    setPlayer1Name('');
    setPlayer1Phone('');
    setPlayer1Email('');
    setPlayer2Name('');
    setPlayer2Phone('');
    setPlayer2Email('');
    setSkillLevel('');
    setCaptainName('');
    setCaptainEmail('');
    setCaptainPhone('');
    setRegistrationNote('');
  };

  const handleCheckInSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    const nextErrors = validateCheckIn();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    if (!selectedPair) return;

    setErrors({});
    setIsSubmitting(true);
    const result = await submitCheckInRequest({
      tournamentId: targetTournamentId,
      pairId: selectedPair.id,
      teamName: selectedPair.teamName,
      requester: { name: checkInCaptainName, email: checkInCaptainEmail, phone: checkInCaptainPhone },
      note: checkInNote,
    });
    setIsSubmitting(false);

    if (!result.ok) {
      setMessage({ type: 'error', text: result.error });
      return;
    }

    setMessage({ type: 'success', text: `Check-in request submitted for organizer approval. Reference ${requestReference(result.id)}.` });
    setLastSubmission({ id: result.id, type: 'check_in', teamName: selectedPair.teamName });
    setPairId('');
    setCheckInCaptainName('');
    setCheckInCaptainEmail('');
    setCheckInCaptainPhone('');
    setCheckInNote('');
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 text-slate-950 dark:bg-slate-950 dark:text-slate-100 sm:py-10">
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-5">
        <section className="rounded-lg border border-white/70 bg-white/75 p-5 shadow-sm shadow-slate-950/5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/75">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Badge variant="info">Public portal</Badge>
                <Badge variant={registrationOpen ? 'success' : 'warning'}>
                  {registrationOpen ? 'Registration open' : registrationWindow?.phase === 'before_open' ? 'Registration not open yet' : 'Registration closed'}
                </Badge>
              </div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{rootTournament.name}</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">
                {rootTournament.date} · {rootTournament.venue}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2 rounded-lg border border-white/70 bg-white/70 px-3 py-2 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <Trophy size={18} />
              {pairs.length} team{pairs.length !== 1 ? 's' : ''}
            </div>
          </div>
        </section>

        <RegistrationBanner tournament={targetTournament} variant="compact" />

        {targetOptions.length > 1 && (
          <Card>
            <Select
              label="Category"
              aria-label="Category"
              value={targetTournamentId}
              onChange={(event) => {
                setSelectedTournamentId(event.target.value);
                setPairId('');
                setCheckInSearch('');
                setErrors({});
                setMessage(null);
                setLastSubmission(null);
              }}
              options={targetOptions}
            />
          </Card>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-white/70 bg-white/70 p-4 shadow-sm shadow-slate-950/5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/70">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
              <Trophy size={14} /> Teams
            </div>
            <p className="mt-2 text-2xl font-black text-slate-950 dark:text-slate-100">{pairs.length}</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{checkedInPairs} checked in</p>
          </div>
          <div className="rounded-lg border border-white/70 bg-white/70 p-4 shadow-sm shadow-slate-950/5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/70">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
              <Clock3 size={14} /> Requests
            </div>
            <p className="mt-2 text-2xl font-black text-slate-950 dark:text-slate-100">{localPendingRequests.length}</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">pending from this device</p>
          </div>
          <div className="rounded-lg border border-white/70 bg-white/70 p-4 shadow-sm shadow-slate-950/5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/70">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
              <ShieldCheck size={14} /> Status
            </div>
            <p className="mt-2 text-sm font-bold text-slate-950 dark:text-slate-100">{registrationOpen ? 'Open for registration' : registrationWindow?.phase === 'before_open' ? 'Opens later' : 'Registration closed'}</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{targetTournament.status.replace('_', ' ')}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg border border-white/70 bg-white/65 p-1 shadow-sm shadow-slate-950/5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/70">
          <Button
            type="button"
            variant={mode === 'register' ? 'primary' : 'ghost'}
            onClick={() => {
              setMode('register');
              setErrors({});
              setMessage(null);
              setLastSubmission(null);
            }}
            className="w-full"
          >
            <UserPlus size={16} /> Register
          </Button>
          <Button
            type="button"
            variant={mode === 'check_in' ? 'primary' : 'ghost'}
            onClick={() => {
              setMode('check_in');
              setErrors({});
              setMessage(null);
              setLastSubmission(null);
            }}
            className="w-full"
          >
            <ClipboardCheck size={16} /> Check in
          </Button>
        </div>

        {message && (
          <div
            role="status"
            className={`flex items-start gap-3 rounded-lg border p-4 text-sm font-medium ${
              message.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200'
            }`}
          >
            {message.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
            <span>{message.text}</span>
          </div>
        )}

        {lastSubmission && (
          <div className="rounded-lg border border-primary-200 bg-primary-50/75 p-4 shadow-sm shadow-primary-900/5 backdrop-blur dark:border-primary-900/60 dark:bg-primary-950/30">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-primary-800 dark:text-primary-200">
                  <ShieldCheck size={17} />
                  {lastSubmission.type === 'register' ? 'Registration request received' : 'Check-in request received'}
                </div>
                <p className="mt-1 text-sm text-primary-800/80 dark:text-primary-200/80">
                  {lastSubmission.teamName} · Reference {requestReference(lastSubmission.id)}
                </p>
              </div>
              <Badge variant="info">Awaiting organizer approval</Badge>
            </div>
          </div>
        )}

        {mode === 'register' && !registrationOpen ? (
          <Card>
            <div role="status" className="flex items-start gap-3 py-2 text-sm text-slate-700 dark:text-slate-200">
              <Lock size={18} className="mt-0.5 shrink-0 text-slate-400" />
              <div>
                <p className="font-bold text-slate-950 dark:text-slate-100">Team registration is not available</p>
                <p className="mt-1">{registrationClosedMessage || 'Registration is closed.'} You can still request a check-in for a registered team.</p>
              </div>
            </div>
          </Card>
        ) : mode === 'register' ? (
          <Card>
            <CardHeader
              title="Team Registration Request"
              subtitle="Organizer approval is required before the team appears in the tournament."
            />
            <form className="space-y-4" onSubmit={handleRegistrationSubmit}>
              <Input
                label="Team name"
                aria-label="Team name"
                value={teamName}
                onChange={(event) => setTeamName(event.target.value)}
                error={errors.teamName}
                required
              />
              <div className={fieldClassName()}>
                <Input
                  label="Player 1"
                  aria-label="Player 1"
                  value={player1Name}
                  onChange={(event) => setPlayer1Name(event.target.value)}
                  error={errors.player1Name}
                  required
                />
                <Input
                  label="Player 2"
                  aria-label="Player 2"
                  value={player2Name}
                  onChange={(event) => setPlayer2Name(event.target.value)}
                  error={errors.player2Name}
                  required
                />
              </div>
              <div className={fieldClassName()}>
                <Input aria-label="Player 1 phone" label="Player 1 phone" value={player1Phone} onChange={(event) => setPlayer1Phone(event.target.value)} />
                <Input aria-label="Player 1 email" label="Player 1 email" type="email" value={player1Email} onChange={(event) => setPlayer1Email(event.target.value)} />
              </div>
              <div className={fieldClassName()}>
                <Input aria-label="Player 2 phone" label="Player 2 phone" value={player2Phone} onChange={(event) => setPlayer2Phone(event.target.value)} />
                <Input aria-label="Player 2 email" label="Player 2 email" type="email" value={player2Email} onChange={(event) => setPlayer2Email(event.target.value)} />
              </div>
              <Select
                label="Skill level"
                aria-label="Skill level"
                value={skillLevel}
                onChange={(event) => setSkillLevel(event.target.value as SkillLevel | '')}
                options={skillOptions}
              />
              <div className={fieldClassName()}>
                <Input
                  label="Captain name"
                  aria-label="Captain name"
                  value={captainName}
                  onChange={(event) => setCaptainName(event.target.value)}
                  error={errors.captainName}
                  required
                />
                <Input
                  label="Captain email"
                  aria-label="Captain email"
                  type="email"
                  value={captainEmail}
                  onChange={(event) => setCaptainEmail(event.target.value)}
                  error={errors.captainEmail}
                />
              </div>
              <Input aria-label="Captain phone" label="Captain phone" value={captainPhone} onChange={(event) => setCaptainPhone(event.target.value)} />
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300">Note</label>
                <textarea
                  value={registrationNote}
                  onChange={(event) => setRegistrationNote(event.target.value)}
                  rows={3}
                  className="w-full rounded-lg border border-white/70 bg-white/72 px-3.5 py-2.5 text-sm text-slate-950 shadow-sm shadow-slate-950/5 outline-none backdrop-blur transition-all duration-150 placeholder:text-slate-400 hover:border-primary-200 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-slate-700/70 dark:bg-slate-950/72 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-primary-700 dark:focus:ring-primary-900/40"
                />
              </div>
              <Button type="submit" disabled={!registrationOpen} loading={isSubmitting}>
                <Send size={16} /> Submit Request
              </Button>
            </form>
          </Card>
        ) : (
          <Card>
            <CardHeader
              title="Check-In Request"
              subtitle="The organizer will confirm arrival before the team is marked checked in."
            />
            <form className="space-y-4" onSubmit={handleCheckInSubmit}>
              <div className="relative">
                <Input
                  label="Find team"
                  aria-label="Find team"
                  value={checkInSearch}
                  onChange={(event) => {
                    setCheckInSearch(event.target.value);
                    setPairId('');
                    setErrors((prev) => {
                      const { pairId: _, ...rest } = prev;
                      return rest;
                    });
                  }}
                  placeholder="Search by team name"
                  className="pl-10"
                  disabled={pairs.length === 0}
                />
                <Search size={16} className="pointer-events-none absolute left-3.5 top-10 text-slate-400 dark:text-slate-500" />
              </div>
              <Select
                label="Team"
                aria-label="Team"
                value={pairId}
                onChange={(event) => setPairId(event.target.value)}
                error={errors.pairId}
                options={[
                  { value: '', label: pairs.length === 0 ? 'No registered teams yet' : filteredPairs.length === 0 ? 'No matching teams' : 'Choose team' },
                  ...filteredPairs.map((pair) => ({
                    value: pair.id,
                    label: pair.checkedIn ? `${pair.teamName} (checked in)` : pair.teamName,
                  })),
                ]}
                disabled={pairs.length === 0}
              />
              {selectedPair && (
                <div className={`rounded-lg border p-3 text-sm ${
                  selectedPair.checkedIn
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : selectedPairPendingCheckIn
                      ? 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200'
                      : 'border-white/70 bg-white/62 text-slate-700 dark:border-slate-800 dark:bg-slate-950/30 dark:text-slate-200'
                }`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{selectedPair.teamName}</span>
                    {selectedPair.checkedIn ? (
                      <Badge variant="success">Already checked in</Badge>
                    ) : selectedPairPendingCheckIn ? (
                      <Badge variant="info">Request pending</Badge>
                    ) : (
                      <Badge variant="warning">Needs organizer approval</Badge>
                    )}
                  </div>
                </div>
              )}
              <div className={fieldClassName()}>
                <Input
                  label="Captain name"
                  aria-label="Captain name"
                  value={checkInCaptainName}
                  onChange={(event) => setCheckInCaptainName(event.target.value)}
                  error={errors.checkInCaptainName}
                  required
                />
                <Input
                  label="Captain email"
                  aria-label="Captain email"
                  type="email"
                  value={checkInCaptainEmail}
                  onChange={(event) => setCheckInCaptainEmail(event.target.value)}
                  error={errors.checkInCaptainEmail}
                />
              </div>
              <Input aria-label="Captain phone" label="Captain phone" value={checkInCaptainPhone} onChange={(event) => setCheckInCaptainPhone(event.target.value)} />
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300">Note</label>
                <textarea
                  value={checkInNote}
                  onChange={(event) => setCheckInNote(event.target.value)}
                  rows={3}
                  className="w-full rounded-lg border border-white/70 bg-white/72 px-3.5 py-2.5 text-sm text-slate-950 shadow-sm shadow-slate-950/5 outline-none backdrop-blur transition-all duration-150 placeholder:text-slate-400 hover:border-primary-200 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-slate-700/70 dark:bg-slate-950/72 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-primary-700 dark:focus:ring-primary-900/40"
                />
              </div>
              <Button type="submit" disabled={pairs.length === 0 || !pairId || selectedPair?.checkedIn || selectedPairPendingCheckIn} loading={isSubmitting}>
                <Send size={16} /> Submit Check-In
              </Button>
            </form>
          </Card>
        )}
      </main>
    </div>
  );
}
