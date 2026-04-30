/**
 * Export standings data as CSV and trigger download
 */
function csvCell(value: string | number | undefined): string {
  const text = String(value ?? '');
  return `"${text.replace(/"/g, '""')}"`;
}

export function exportStandingsCSV(
  stats: Array<{
    teamName: string;
    played: number;
    won: number;
    lost: number;
    winRate: number;
    setsWon: number;
    setsLost: number;
    ptsFor: number;
    ptsAgainst: number;
  }>,
  filename: string = 'standings.csv'
): void {
  const header = 'Rank,Team,Played,Won,Lost,Win%,Sets Won,Sets Lost,Points For,Points Against';
  const rows = stats.map((s, i) =>
    `${i + 1},"${s.teamName}",${s.played},${s.won},${s.lost},${Math.round(s.winRate * 100)}%,${s.setsWon},${s.setsLost},${s.ptsFor},${s.ptsAgainst}`
  );

  const csv = [header, ...rows].join('\n');
  downloadFile(csv, filename, 'text/csv');
}

/**
 * Export simple stats table as CSV
 */
export function exportSimpleStatsCSV(
  stats: Array<{
    teamName: string;
    played: number;
    won: number;
    lost: number;
    winRate: number;
    sw: number;
    sl: number;
    ptsFor: number;
    ptsAgn: number;
    avg: number;
  }>,
  filename: string = 'team-stats.csv'
): void {
  const header = 'Rank,Team,Played,Won,Lost,Win%,Sets Won,Sets Lost,Points For,Points Against,Avg/Match';
  const rows = stats.map((s, i) =>
    `${i + 1},"${s.teamName}",${s.played},${s.won},${s.lost},${Math.round(s.winRate * 100)}%,${s.sw},${s.sl},${s.ptsFor},${s.ptsAgn},${s.avg}`
  );

  const csv = [header, ...rows].join('\n');
  downloadFile(csv, filename, 'text/csv');
}

/**
 * Trigger a file download in the browser
 */
export function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Print the current page with a clean layout (hides nav)
 */
export function printPage(): void {
  window.print();
}

/**
 * Generate a plain-text tournament summary for WhatsApp/messaging
 */
export function exportTournamentSummaryText(
  name: string,
  stats: Array<{ teamName: string; won: number; lost: number; winRate: number; ptsFor: number }>,
  totalMatches: number,
  completedMatches: number
): string {
  const lines: string[] = [
    `🏸 ${name}`,
    `📊 ${completedMatches}/${totalMatches} matches completed`,
    '',
    '🏆 Standings:',
  ];

  stats.slice(0, 10).forEach((s, i) => {
    const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
    lines.push(`${medal} ${s.teamName} — ${s.won}W/${s.lost}L (${Math.round(s.winRate * 100)}%)`);
  });

  if (stats.length > 10) {
    lines.push(`... and ${stats.length - 10} more teams`);
  }

  lines.push('', '🏸 Shuttle Smashers Tournament');
  return lines.join('\n');
}

/**
 * Export full match results as CSV
 */
export function exportResultsCSV(
  matches: Array<{
    pair1Name: string;
    pair2Name: string;
    winnerName: string;
    stage: string;
    scoreLine: string;
  }>,
  filename: string = 'match-results.csv'
): void {
  const header = '#,Team 1,Team 2,Winner,Stage,Score';
  const rows = matches.map((m, i) =>
    `${i + 1},"${m.pair1Name}","${m.pair2Name}","${m.winnerName}","${m.stage}","${m.scoreLine}"`
  );

  const csv = [header, ...rows].join('\n');
  downloadFile(csv, filename, 'text/csv');
}

/**
 * Export the match schedule as CSV for court marshals, WhatsApp, or spreadsheets.
 */
export function exportScheduleCSV(
  matches: Array<{
    scheduledTime: string;
    courtName: string;
    pair1Name: string;
    pair2Name: string;
    stage: string;
    status: string;
  }>,
  filename: string = 'match-schedule.csv'
): void {
  const header = 'Time,Court,Team 1,Team 2,Stage,Status';
  const rows = matches.map((match) => [
    csvCell(match.scheduledTime || 'TBD'),
    csvCell(match.courtName || 'TBD'),
    csvCell(match.pair1Name),
    csvCell(match.pair2Name),
    csvCell(match.stage),
    csvCell(match.status),
  ].join(','));

  downloadFile([header, ...rows].join('\n'), filename, 'text/csv');
}

/**
 * Share text using Web Share API with clipboard fallback
 */
export async function shareText(text: string, title: string): Promise<'shared' | 'copied' | 'failed'> {
  // Try native share API first
  if (navigator.share) {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (err) {
      // User cancelled or share failed, fall through to clipboard
      if ((err as DOMException)?.name === 'AbortError') return 'failed';
    }
  }

  // Fallback: copy to clipboard
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}

/**
 * Export global leaderboard stats as CSV
 */
export function exportGlobalStatsCSV(
  stats: Array<{
    teamName: string;
    tournamentsPlayed: number;
    totalMatches: number;
    wins: number;
    losses: number;
    winRate: number;
    totalPointsFor: number;
    totalPointsAgainst: number;
    setsWon: number;
    setsLost: number;
    avgPointsPerMatch: number;
    bestFinish: string;
  }>,
  filename: string = 'global-leaderboard.csv'
): void {
  const header = 'Rank,Team,Tournaments,Matches,Won,Lost,Win%,Points For,Points Against,Sets Won,Sets Lost,Avg/Match,Best Finish';
  const rows = stats.map((s, i) =>
    `${i + 1},"${s.teamName}",${s.tournamentsPlayed},${s.totalMatches},${s.wins},${s.losses},${Math.round(s.winRate * 100)}%,${s.totalPointsFor},${s.totalPointsAgainst},${s.setsWon},${s.setsLost},${s.avgPointsPerMatch},"${s.bestFinish}"`
  );

  const csv = [header, ...rows].join('\n');
  downloadFile(csv, filename, 'text/csv');
}
