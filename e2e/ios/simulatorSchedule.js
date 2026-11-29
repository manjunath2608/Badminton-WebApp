import { useState } from 'react';
import { useWeeklySchedule as useSheet } from '../../src/weekly/useWeeklySchedule.ts';

export function useWeeklySchedule() {
  const board = useSheet();
  const [saved, setSaved] = useState({});
  if (!new URLSearchParams(location.search).has('edit-fixture')) return board;
  return {
    ...board,
    source: 'app',
    records: { ...board.records, ...saved },
    saveSession: async (id, session) => setSaved(existing => ({ ...existing, [id]: session })),
  };
}
