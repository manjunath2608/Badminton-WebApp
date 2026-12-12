import { useEffect, useState } from 'react';
import { useWeeklySchedule as useSheet } from '../../src/weekly/useWeeklySchedule.ts';

export function useWeeklySchedule() {
  const board = useSheet();
  const [saved, setSaved] = useState({});
  useEffect(() => {
    const update = ({ detail }) => setSaved(existing => ({ ...existing, [detail.id]: detail.session }));
    window.addEventListener('fixture-roster-change', update);
    return () => window.removeEventListener('fixture-roster-change', update);
  }, []);
  if (!new URLSearchParams(location.search).has('edit-fixture')) return board;
  return {
    ...board,
    members: new URLSearchParams(location.search).has('picker-fixture')
      ? { alex: { name: 'Alex', tier: '' }, alexander: { name: 'Alexander', tier: '' } }
      : board.members,
    source: 'app',
    records: board.records && { ...board.records, ...saved },
    saveSession: async (id, session) => setSaved(existing => ({ ...existing, [id]: session })),
  };
}
