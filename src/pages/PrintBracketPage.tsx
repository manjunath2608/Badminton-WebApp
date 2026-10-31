import { removeWithdrawnFromStandings } from '../utils/tournamentEligibility';
import { useParams } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useGroupStore } from '../stores/groupStore';
import { useCourtStore } from '../stores/courtStore';
import { formatMatchSchedule, formatMatchScoreLine, formatStageName, formatDate } from '../utils/formatters';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { markWildcardQualification } from '../utils/qualification';
import { generateQRCodeDataURL } from '../utils/qrCode';
import { useMemo } from 'react';
import { useSyncStatus } from '../components/FirebaseSyncProvider';
import type { BracketSlot, Match, MatchBracket, MatchStage } from '../types';
import { getMatchStageLabel } from '../utils/matchStageLabel';
import { getPlateLabel } from '../utils/plateBracket';

const PRINT_STAGE_ORDER: MatchStage[] = ['round_of_64', 'round_of_32', 'round_of_16', 'quarterfinal', 'semifinal', 'final'];
const PRINT_MATCH_STAGE_ORDER: MatchStage[] = [...PRINT_STAGE_ORDER, 'third_place'];

function comparePrintMatches(a: Match, b: Match): number {
  const stageDiff = PRINT_MATCH_STAGE_ORDER.indexOf(a.stage) - PRINT_MATCH_STAGE_ORDER.indexOf(b.stage);
  if (stageDiff !== 0) return stageDiff;

  return (a.scheduledTime || '').localeCompare(b.scheduledTime || '')
    || (a.round || 0) - (b.round || 0)
    || a.createdAt.localeCompare(b.createdAt)
    || a.id.localeCompare(b.id);
}

function buildPrintWaveColumns(matches: Match[]): Match[][] {
  const columns: { matches: Match[]; pairIds: Set<string> }[] = [];

  [...matches].sort(comparePrintMatches).forEach((match) => {
    const column = columns.find(candidate => (
      !candidate.pairIds.has(match.pair1Id) && !candidate.pairIds.has(match.pair2Id)
    ));

    if (column) {
      column.matches.push(match);
      column.pairIds.add(match.pair1Id);
      column.pairIds.add(match.pair2Id);
      return;
    }

    columns.push({
      matches: [match],
      pairIds: new Set([match.pair1Id, match.pair2Id]),
    });
  });

  return columns.map(column => column.matches);
}

export function PrintBracketPage() {
  const { id } = useParams<{ id: string }>();
  const tournaments = useTournamentStore((s) => s.tournaments);
  // An event with categories has no draw of its own: print one sheet per category.
  const categories = id
    ? Object.values(tournaments)
      .filter((candidate) => candidate.parentTournamentId === id)
      .sort((a, b) => (a.categoryLabel || '').localeCompare(b.categoryLabel || ''))
    : [];
  if (categories.length === 0) return <PrintBracketSheet tid={id} />;
  return (
    <div className="bg-white text-slate-900 min-h-screen">
      <PrintToolbar />
      {categories.map((category, index) => (
        <div key={category.id} className={index > 0 ? 'page-break-before' : ''}>
          <PrintBracketSheet tid={category.id} embedded />
        </div>
      ))}
    </div>
  );
}

function PrintToolbar() {
  return (
    <div className="p-4 flex justify-between items-center gap-3 border-b" data-print-hide>
      <button
        onClick={() => window.history.back()}
        className="inline-flex min-h-11 items-center px-2 text-sm text-primary-700 hover:text-primary-800 font-medium"
      >
        &larr; Back
      </button>
      <button
        onClick={() => window.print()}
        className="min-h-11 px-4 py-2 bg-primary-700 text-white rounded-lg text-sm font-medium hover:bg-primary-800"
      >
        Print / Save PDF
      </button>
    </div>
  );
}

function PrintBracketSheet({ tid, embedded = false }: { tid?: string; embedded?: boolean }) {
  const tournament = useTournamentStore((s) => (tid ? s.tournaments[tid] : undefined));
  const { getMatchesByTournament, getMatchesByGroup, getMatchesByStage } = useMatchStore();
  const { getPair } = usePairStore();
  const { getGroupsByTournament } = useGroupStore();
  const getCourt = useCourtStore((s) => s.getCourt);
  const syncStatus = useSyncStatus();

  const groups = getGroupsByTournament(tid || '');
  const allMatches = getMatchesByTournament(tid || '');
  const knockoutMatches = allMatches.filter(
    (m) => m.stage !== 'group' && m.stage !== 'knockout_round_robin'
  );
  const bracketSlots = tournament?.knockoutBracket?.slots || [];
  const plateSlots = tournament?.plateBracket?.slots || [];
  const allBracketSlots = [...bracketSlots, ...plateSlots];
  const printableKnockoutMatches = knockoutMatches.filter((match) => {
    if (match.stage !== 'third_place') return true;
    const slot = allBracketSlots.find((s) => s.matchId === match.id);
    const pair1Id = slot?.pair1Id || match.pair1Id;
    const pair2Id = slot?.pair2Id || match.pair2Id;
    return !!match.score.winnerId || !!(pair1Id && pair2Id);
  });
  const rrKnockoutMatches = getMatchesByStage(tid || '', 'knockout_round_robin');
  const bracketMatchesById = new Map(knockoutMatches.map((match) => [match.id, match]));
  const bracketStages = PRINT_STAGE_ORDER.filter((stage) => bracketSlots.some((slot) => slot.stage === stage));
  const rrPrintColumns = buildPrintWaveColumns(rrKnockoutMatches);
  const fallbackKnockoutMatches = bracketStages.length === 0 && plateSlots.length === 0 ? printableKnockoutMatches : [];

  const pairNames = new Map<string, string>();
  allMatches.forEach((match) => {
    const p1 = getPair(match.pair1Id);
    const p2 = getPair(match.pair2Id);
    if (p1) pairNames.set(p1.id, p1.teamName);
    if (p2) pairNames.set(p2.id, p2.teamName);
  });

  const shareUrl = typeof window !== 'undefined' ? window.location.origin + window.location.pathname + `#/tournament/${tid}/follow` : '';
  const qrDataUrl = useMemo(() => (shareUrl ? generateQRCodeDataURL(shareUrl, 4) : ''), [shareUrl]);

  if (!tid || !tournament) {
    if (tid && (syncStatus === 'syncing' || syncStatus === 'disconnected')) {
      return <div className="p-10 text-center text-slate-500">Loading tournament...</div>;
    }

    return <div className="p-10 text-center text-slate-500">Tournament not found</div>;
  }

  const getTeamName = (pairId?: string) => pairId ? getPair(pairId)?.teamName || pairNames.get(pairId) || 'TBD' : 'TBD';
  const getSlotPairIds = (slot: BracketSlot, match?: Match) => ({
    pair1Id: slot.pair1Id || match?.pair1Id,
    pair2Id: slot.pair2Id || match?.pair2Id,
  });
  const advancersPerGroup = tournament.settings.pairsAdvancingPerGroup || 1;
  // Withdrawn teams leave the ranking (ranks close up, qualification follows) and are listed below the real teams.
  const withdrawnPairIds = new Set(
    groups.flatMap((group) => group.pairIds).filter((pairId) => {
      const pair = getPair(pairId);
      return !!(pair?.withdrawn || pair?.withdrawnAt);
    })
  );
  const allStandingsByName = new Map(
    groups.map((group) => [
      group.name,
      calculateGroupStandings(group.pairIds, getMatchesByGroup(group.id), pairNames, advancersPerGroup),
    ])
  );
  const rawStandingsByName = new Map(
    groups.map((group) => [
      group.name,
      removeWithdrawnFromStandings(allStandingsByName.get(group.name) ?? [], withdrawnPairIds, advancersPerGroup),
    ])
  );
  const markedStandingsByName = markWildcardQualification(
    rawStandingsByName,
    groups.map((group) => group.name).sort(),
    advancersPerGroup,
    {
      wildcardAdvancers: tournament.settings.wildcardAdvancers,
      qualifiedTeamsCount: tournament.settings.qualifiedTeamsCount,
    }
  );
  const standingsByGroupId = new Map(
    groups.map((group) => {
      const competing = markedStandingsByName.get(group.name) || rawStandingsByName.get(group.name) || [];
      const withdrawn = (allStandingsByName.get(group.name) ?? [])
        .filter((row) => withdrawnPairIds.has(row.pairId))
        .map((row, index) => ({ ...row, rank: competing.length + index + 1, qualified: false }));
      return [group.id, [...competing, ...withdrawn]];
    })
  );
  const renderBracketSlotCard = (slot: BracketSlot, kind: MatchBracket = 'main') => {
    const match = slot.matchId ? bracketMatchesById.get(slot.matchId) : undefined;
    const { pair1Id, pair2Id } = getSlotPairIds(slot, match);
    const winnerId = slot.winnerId || match?.score.winnerId;
    const schedule = match ? formatMatchSchedule(match.scheduledTime, match.courtId ? getCourt(match.courtId)?.name : undefined) : '';
    const scoreLine = match?.status === 'forfeit' ? 'Walkover' : match && match.status === 'completed' ? formatMatchScoreLine(match.score.sets) : '–';

    return (
      <div key={slot.id} className="border-2 border-slate-200 rounded-lg overflow-hidden bg-white no-page-break">
        {[pair1Id, pair2Id].map((pairId, index) => (
          <div
            key={`${slot.id}-${pairId || index}`}
            className={`flex items-center justify-between gap-2 px-3 py-2 text-sm ${index === 1 ? 'border-t border-slate-100' : ''} ${winnerId && winnerId === pairId ? 'bg-green-50 font-bold text-green-700' : ''}`}
          >
            <span className="min-w-0 break-words">{getTeamName(pairId)}</span>
          </div>
        ))}
        <div className="border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
          <div className="flex items-center justify-between gap-2">
            <span>{schedule || getMatchStageLabel({ stage: slot.stage, bracket: kind }, tournament)}</span>
            <span className="font-mono">{scoreLine}</span>
          </div>
        </div>
      </div>
    );
  };
  const renderPrintMatchCard = (match: Match) => {
    const schedule = formatMatchSchedule(match.scheduledTime, match.courtId ? getCourt(match.courtId)?.name : undefined);
    const done = match.status === 'completed' || match.status === 'forfeit';

    return (
      <div key={match.id} className="border-2 border-slate-200 rounded-lg overflow-hidden bg-white no-page-break">
        {[match.pair1Id, match.pair2Id].map((pairId, index) => (
          <div
            key={`${match.id}-${pairId}`}
            className={`flex items-center justify-between gap-2 px-3 py-2 text-sm ${index === 1 ? 'border-t border-slate-100' : ''} ${match.score.winnerId === pairId ? 'bg-green-50 font-bold text-green-700' : ''}`}
          >
            <span className="min-w-0 break-words">{getTeamName(pairId)}</span>
          </div>
        ))}
        <div className="border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
          <div className="flex items-center justify-between gap-2">
            <span>{schedule || getMatchStageLabel(match, tournament)}</span>
            <span className="font-mono">{match.status === 'forfeit' ? 'Walkover' : done ? formatMatchScoreLine(match.score.sets) : '–'}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="bg-white text-slate-900 min-h-screen">
      {/* Print button - hidden in print */}
      {!embedded && <PrintToolbar />}

      <div className="max-w-4xl mx-auto p-4 sm:p-8">
        {/* Tournament Header */}
        <div className="text-center mb-8 border-b-2 border-slate-200 pb-6">
          <h1 className="text-2xl sm:text-3xl font-black mb-1 break-words">{tournament.name}</h1>
          <p className="text-slate-500">
            {tournament.venue} &middot; {formatDate(tournament.date)}
          </p>
          <p className="text-xs text-slate-600 mt-1">
            {allMatches.filter((m) => m.status === 'completed').length}/{allMatches.length} matches
            completed
          </p>
        </div>

        {/* Group Standings */}
        {groups.length > 0 && (
          <div className="mb-8">
            <h2 className="text-xl font-bold mb-4">Group Stage Standings</h2>
            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
              {groups.map((group) => {
                const st = standingsByGroupId.get(group.id) || [];
                return (
                  <div key={group.id} className="border rounded-lg p-3 no-page-break">
                    <h3 className="font-bold mb-2">Group {group.name}</h3>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-slate-500">
                          <th className="text-left py-1 px-1">#</th>
                          <th className="text-left py-1 px-1">Team</th>
                          <th className="text-center py-1 px-1">W</th>
                          {tournament.settings.allowMatchDraws && <th className="text-center py-1 px-1">D</th>}
                          <th className="text-center py-1 px-1">L</th>
                          <th className="text-center py-1 px-1">PD</th>
                        </tr>
                      </thead>
                      <tbody>
                        {st.map((s) => (
                          <tr
                            key={s.pairId}
                            className={s.qualified ? 'bg-green-50 font-medium' : withdrawnPairIds.has(s.pairId) ? 'text-slate-600' : ''}
                          >
                            <td className="py-1 px-1">{withdrawnPairIds.has(s.pairId) ? '–' : s.rank}</td>
                            <td className="py-1 px-1 break-words">
                              {s.teamName}
                              {withdrawnPairIds.has(s.pairId) && <span className="ml-1 text-xs font-semibold text-red-800">Withdrawn</span>}
                            </td>
                            <td className="py-1 px-1 text-center">{s.wins}</td>
                            {tournament.settings.allowMatchDraws && <td className="py-1 px-1 text-center">{s.draws || 0}</td>}
                            <td className="py-1 px-1 text-center">{s.losses}</td>
                            <td className="py-1 px-1 text-center">
                              {s.pointDifference > 0 ? '+' : ''}
                              {s.pointDifference}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Group Match Schedule */}
        {groups.length > 0 && (
          <div className="mb-8 page-break-before">
            <h2 className="text-xl font-bold mb-4">Group Stage Matches</h2>
            {groups.map((group) => {
              const ms = getMatchesByGroup(group.id);
              const rounds = [...new Set(ms.map((m) => m.round || 1))].sort((a, b) => a - b);
              return (
                <div key={group.id} className="mb-4 no-page-break">
                  <h3 className="font-bold mb-2 text-sm text-slate-600">Group {group.name}</h3>
                  {rounds.map((round) => (
                    <div key={round} className="mb-2">
                      <div className="text-xs text-slate-600 font-semibold mb-1">Round {round}</div>
                      {ms
                        .filter((m) => (m.round || 1) === round)
                        .map((m) => (
                          <div key={m.id} className="flex items-center justify-between text-sm py-1 border-b border-slate-100">
                            <div>
                              <span className={m.score.winnerId === m.pair1Id ? 'font-bold' : ''}>
                                {getPair(m.pair1Id)?.teamName || '?'}
                              </span>
                              <span className="text-slate-600 mx-1">vs</span>
                              <span className={m.score.winnerId === m.pair2Id ? 'font-bold' : ''}>
                                {getPair(m.pair2Id)?.teamName || '?'}
                              </span>
                              {formatMatchSchedule(m.scheduledTime, m.courtId ? getCourt(m.courtId)?.name : undefined) && (
                                <div className="text-[11px] text-slate-600">
                                  {formatMatchSchedule(m.scheduledTime, m.courtId ? getCourt(m.courtId)?.name : undefined)}
                                </div>
                              )}
                            </div>
                            <span className="font-mono text-xs text-slate-500">
                              {m.status === 'forfeit' ? 'Walkover' : m.status === 'completed' ? formatMatchScoreLine(m.score.sets) : '–'}
                            </span>
                          </div>
                        ))}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}

        {/* Knockout brackets: main first, then the Plate, each on its own page with its own title */}
        {([
          { kind: 'main' as const, title: 'Knockout Bracket', slots: bracketSlots },
          { kind: 'plate' as const, title: `${getPlateLabel(tournament)} Bracket`, slots: plateSlots },
        ]).map(({ kind, title, slots }) => {
          const stages = PRINT_STAGE_ORDER.filter((stage) => slots.some((slot) => slot.stage === stage));
          if (stages.length === 0) return null;
          const thirdSlots = slots
            .filter((slot) => slot.stage === 'third_place')
            .sort((x, y) => x.position - y.position);
          return (
            <div key={kind} className="mb-8 page-break-before" data-testid={`print-bracket-${kind}`}>
              <h2 className="text-xl font-bold mb-4">{title}</h2>
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="inline-flex min-w-max gap-6">
                  {stages.map((stage) => {
                    const stageSlots = slots
                      .filter((slot) => slot.stage === stage)
                      .sort((x, y) => x.position - y.position);

                    return (
                      <div key={stage} className="w-[210px]">
                        <div className="mb-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-center text-xs font-black uppercase tracking-[0.16em] text-slate-500">
                          {formatStageName(stage)}
                        </div>
                        <div className="space-y-3">
                          {stageSlots.map((slot) => (
                            <div key={slot.id} className="relative">
                              {stage !== stages[stages.length - 1] && (
                                <div className="pointer-events-none absolute left-full top-1/2 h-px w-6 -translate-y-1/2 bg-slate-300" />
                              )}
                              {renderBracketSlotCard(slot, kind)}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {thirdSlots.length > 0 && (
                  <div className="mt-5 border-t border-slate-200 pt-4">
                    <div className="mb-3 text-xs font-black uppercase tracking-[0.16em] text-slate-500">3rd Place Playoff</div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {thirdSlots.map((slot) => renderBracketSlotCard(slot, kind))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {fallbackKnockoutMatches.length > 0 && (
          <div className="mb-8 page-break-before">
            <h2 className="text-xl font-bold mb-4">Knockout Bracket</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {[...fallbackKnockoutMatches].sort(comparePrintMatches).map(renderPrintMatchCard)}
            </div>
          </div>
        )}

        {/* Knockout Round Robin */}
        {rrKnockoutMatches.length > 0 && (
          <div className="mb-8 page-break-before">
            <h2 className="text-xl font-bold mb-4">Knockout Round Robin</h2>
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="inline-flex min-w-max gap-6">
                {rrPrintColumns.map((column, columnIndex) => (
                  <div key={columnIndex} className="w-[210px]">
                    <div className="mb-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-center text-xs font-black uppercase tracking-[0.16em] text-slate-500">
                      Wave {columnIndex + 1}
                    </div>
                    <div className="space-y-3">
                      {column.map((match) => (
                        <div key={match.id} className="relative">
                          {columnIndex < rrPrintColumns.length - 1 && (
                            <div className="pointer-events-none absolute left-full top-1/2 h-px w-6 -translate-y-1/2 bg-slate-300" />
                          )}
                          {renderPrintMatchCard(match)}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* QR Code Footer */}
        <div className="mt-10 pt-6 border-t-2 border-slate-200 flex items-center justify-between">
          <div>
            <p className="text-sm text-slate-500">Scan to follow the live tournament</p>
            <p className="text-xs text-slate-600 mt-1 max-w-[280px] break-all">{shareUrl}</p>
          </div>
          {qrDataUrl && <img src={qrDataUrl} alt="QR Code" className="w-24 h-24" />}
        </div>
      </div>
    </div>
  );
}
