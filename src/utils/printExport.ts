/**
 * Export standings data as CSV and trigger download
 */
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
function downloadFile(content: string, filename: string, mimeType: string): void {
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
