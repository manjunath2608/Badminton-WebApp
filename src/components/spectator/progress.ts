/** Percent done, never rounded up to 100 while a match is still open (199 of 200 reads 99%, not 100%). */
export function progressPercent(played: number, total: number) {
  if (total <= 0) return 0;
  const pct = Math.round((played / total) * 100);
  return played < total ? Math.min(pct, 99) : Math.min(pct, 100);
}
