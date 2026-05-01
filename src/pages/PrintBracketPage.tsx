import { useParams } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useGroupStore } from '../stores/groupStore';
import { useCourtStore } from '../stores/courtStore';
import { formatMatchSchedule, formatMatchScoreLine, formatStageName, formatDate } from '../utils/formatters';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { generateQRCodeDataURL } from '../utils/qrCode';
import { useMemo } from 'react';
import { useSyncStatus } from '../components/FirebaseSyncProvider';

export function PrintBracketPage() {
  const { id: tid } = useParams<{ id: string }>();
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
  const printableKnockoutMatches = knockoutMatches.filter((match) => {
    if (match.stage !== 'third_place') return true;
    const slot = bracketSlots.find((s) => s.matchId === match.id);
    const pair1Id = slot?.pair1Id || match.pair1Id;
    const pair2Id = slot?.pair2Id || match.pair2Id;
    return !!match.score.winnerId || !!(pair1Id && pair2Id);
  });
  const rrKnockoutMatches = getMatchesByStage(tid || '', 'knockout_round_robin');

  const pairNames = new Map<string, string>();
  allMatches.forEach((match) => {
    const p1 = getPair(match.pair1Id);
    const p2 = getPair(match.pair2Id);
    if (p1) pairNames.set(p1.id, p1.teamName);
    if (p2) pairNames.set(p2.id, p2.teamName);
  });

  const shareUrl = typeof window !== 'undefined' ? window.location.origin + window.location.pathname + `#/tournament/${tid}/scoreboard` : '';
  const qrDataUrl = useMemo(() => (shareUrl ? generateQRCodeDataURL(shareUrl, 4) : ''), [shareUrl]);

  if (!tid || !tournament) {
    if (tid && (syncStatus === 'syncing' || syncStatus === 'disconnected')) {
      return <div className="p-10 text-center text-slate-500">Loading tournament...</div>;
    }

    return <div className="p-10 text-center text-slate-500">Tournament not found</div>;
  }

  const handlePrint = () => window.print();

  return (
    <div className="bg-white text-slate-900 min-h-screen">
      {/* Print button - hidden in print */}
      <div className="p-4 flex justify-between items-center border-b" data-print-hide>
        <button
          onClick={() => window.history.back()}
          className="text-sm text-primary-600 hover:text-primary-700 font-medium"
        >
          &larr; Back
        </button>
        <button
          onClick={handlePrint}
          className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700"
        >
          Print / Save PDF
        </button>
      </div>

      <div className="max-w-4xl mx-auto p-8">
        {/* Tournament Header */}
        <div className="text-center mb-8 border-b-2 border-slate-200 pb-6">
          <h1 className="text-3xl font-black mb-1">🏸 {tournament.name}</h1>
          <p className="text-slate-500">
            {tournament.venue} &middot; {formatDate(tournament.date)}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {allMatches.filter((m) => m.status === 'completed').length}/{allMatches.length} matches
            completed
          </p>
        </div>

        {/* Group Standings */}
        {groups.length > 0 && (
          <div className="mb-8">
            <h2 className="text-xl font-bold mb-4">Group Stage Standings</h2>
            <div className="grid gap-4 grid-cols-2">
              {groups.map((group) => {
                const ms = getMatchesByGroup(group.id);
                const st = calculateGroupStandings(group.pairIds, ms, pairNames, tournament.settings.pairsAdvancingPerGroup || 1);
                return (
                  <div key={group.id} className="border rounded-lg p-3 no-page-break">
                    <h3 className="font-bold mb-2">Group {group.name}</h3>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-slate-500">
                          <th className="text-left py-1 px-1">#</th>
                          <th className="text-left py-1 px-1">Team</th>
                          <th className="text-center py-1 px-1">W</th>
                          <th className="text-center py-1 px-1">L</th>
                          <th className="text-center py-1 px-1">PD</th>
                        </tr>
                      </thead>
                      <tbody>
                        {st.map((s) => (
                          <tr
                            key={s.pairId}
                            className={s.qualified ? 'bg-green-50 font-medium' : ''}
                          >
                            <td className="py-1 px-1">{s.rank}</td>
                            <td className="py-1 px-1">{s.teamName}</td>
                            <td className="py-1 px-1 text-center">{s.wins}</td>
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
                      <div className="text-xs text-slate-400 font-semibold mb-1">Round {round}</div>
                      {ms
                        .filter((m) => (m.round || 1) === round)
                        .map((m) => (
                          <div key={m.id} className="flex items-center justify-between text-sm py-1 border-b border-slate-100">
                            <div>
                              <span className={m.score.winnerId === m.pair1Id ? 'font-bold' : ''}>
                                {getPair(m.pair1Id)?.teamName || '?'}
                              </span>
                              <span className="text-slate-400 mx-1">vs</span>
                              <span className={m.score.winnerId === m.pair2Id ? 'font-bold' : ''}>
                                {getPair(m.pair2Id)?.teamName || '?'}
                              </span>
                              {formatMatchSchedule(m.scheduledTime, m.courtId ? getCourt(m.courtId)?.name : undefined) && (
                                <div className="text-[11px] text-slate-400">
                                  {formatMatchSchedule(m.scheduledTime, m.courtId ? getCourt(m.courtId)?.name : undefined)}
                                </div>
                              )}
                            </div>
                            <span className="font-mono text-xs text-slate-500">
                              {m.status === 'completed' ? formatMatchScoreLine(m.score.sets) : '–'}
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

        {/* Knockout Bracket */}
        {printableKnockoutMatches.length > 0 && (
          <div className="mb-8 page-break-before">
            <h2 className="text-xl font-bold mb-4">Knockout Bracket</h2>
            <div className="space-y-3">
              {printableKnockoutMatches
                .sort((a, b) => {
                  const stageOrder = ['round_of_16', 'quarterfinal', 'semifinal', 'final', 'third_place'];
                  return stageOrder.indexOf(a.stage) - stageOrder.indexOf(b.stage);
                })
                .map((m) => (
                  <div key={m.id} className="border rounded-lg p-3 no-page-break">
                    <div className="text-xs text-slate-500 mb-1 font-semibold">{formatStageName(m.stage)}</div>
                    {formatMatchSchedule(m.scheduledTime, m.courtId ? getCourt(m.courtId)?.name : undefined) && (
                      <div className="text-[11px] text-slate-400 mb-1">
                        {formatMatchSchedule(m.scheduledTime, m.courtId ? getCourt(m.courtId)?.name : undefined)}
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <div>
                        <span className={`font-medium ${m.score.winnerId === m.pair1Id ? 'text-green-700 font-bold' : ''}`}>
                          {getPair(m.pair1Id)?.teamName || 'TBD'}
                        </span>
                        <span className="text-slate-400 mx-2">vs</span>
                        <span className={`font-medium ${m.score.winnerId === m.pair2Id ? 'text-green-700 font-bold' : ''}`}>
                          {getPair(m.pair2Id)?.teamName || 'TBD'}
                        </span>
                      </div>
                      <span className="font-mono text-sm text-slate-600">
                        {m.status === 'completed' ? formatMatchScoreLine(m.score.sets) : '–'}
                      </span>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Knockout Round Robin */}
        {rrKnockoutMatches.length > 0 && (
          <div className="mb-8 page-break-before">
            <h2 className="text-xl font-bold mb-4">Knockout Round Robin</h2>
            <div className="space-y-2">
              {rrKnockoutMatches.map((m) => (
                <div key={m.id} className="border rounded-lg p-3 flex items-center justify-between no-page-break">
                  <div>
                    <span className={m.score.winnerId === m.pair1Id ? 'font-bold text-green-700' : ''}>
                      {getPair(m.pair1Id)?.teamName || 'TBD'}
                    </span>
                    <span className="text-slate-400 mx-2">vs</span>
                    <span className={m.score.winnerId === m.pair2Id ? 'font-bold text-green-700' : ''}>
                      {getPair(m.pair2Id)?.teamName || 'TBD'}
                    </span>
                    {formatMatchSchedule(m.scheduledTime, m.courtId ? getCourt(m.courtId)?.name : undefined) && (
                      <div className="text-[11px] text-slate-400">
                        {formatMatchSchedule(m.scheduledTime, m.courtId ? getCourt(m.courtId)?.name : undefined)}
                      </div>
                    )}
                  </div>
                  <span className="font-mono text-sm text-slate-600">
                    {m.status === 'completed' ? formatMatchScoreLine(m.score.sets) : '–'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* QR Code Footer */}
        <div className="mt-10 pt-6 border-t-2 border-slate-200 flex items-center justify-between">
          <div>
            <p className="text-sm text-slate-500">Scan to view live scoreboard</p>
            <p className="text-xs text-slate-400 mt-1 max-w-[280px] break-all">{shareUrl}</p>
          </div>
          {qrDataUrl && <img src={qrDataUrl} alt="QR Code" className="w-24 h-24" />}
        </div>
      </div>
    </div>
  );
}
