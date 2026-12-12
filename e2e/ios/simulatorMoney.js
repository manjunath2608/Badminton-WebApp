import { useState } from 'react';
import { useWeeklyLedger as useBook } from '../../src/weekly/useWeeklyMoney.ts';
import { playerKey } from '../../src/weekly/club.ts';
import { rosterRemovalPatch } from '../../src/weekly/rosterRemoval.ts';
export { useWeeklyStatuses } from '../../src/weekly/useWeeklyMoney.ts';

export function useWeeklyLedger(enabled) {
  const book = useBook(enabled);
  const [ledger, setLedger] = useState(() => ({ payments: { next: {
    [playerKey('Roster 01')]: { name: 'Roster 01', status: 'paid', method: 'external', amount: 10000 },
  } } }));
  if (!enabled || !new URLSearchParams(location.search).has('settlement-fixture')) return book;
  return { ...book, ledger, async removePlayer(id, request, choice) {
    const patch = rosterRemovalPatch(id, request, choice, crypto.randomUUID(), Date.now());
    const next = structuredClone(ledger);
    for (const [path, value] of Object.entries(patch)) {
      if (!path.startsWith('weeklyMoney/ledger/')) continue;
      const parts = path.split('/').slice(2);
      const key = parts.pop();
      const parent = parts.reduce((current, child) => current[child] ??= {}, next);
      parent[key] = value.cancelledAt?.['.sv'] === 'timestamp' ? { ...value, cancelledAt: Date.now() } : value;
    }
    setLedger(next);
    window.dispatchEvent(new CustomEvent('fixture-roster-change', {detail: {id, session:patch['weeklyClub/sessions/' + id]}}));
  } };
}
