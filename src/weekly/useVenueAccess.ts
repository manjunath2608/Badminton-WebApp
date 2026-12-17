import { useEffect, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { getFirebaseDatabase } from '../lib/firebase';

export function useVenueAccess(initial?: Record<string, string>, enabled = true) {
  const [codes, setCodes] = useState<Record<string, string> | null>(() => initial ?? (getFirebaseDatabase() ? null : {}));
  const [error, setError] = useState('');
  useEffect(() => {
    const db = getFirebaseDatabase();
    if (!db || !enabled) return;
    return onValue(
      ref(db, 'weeklyVenueAccess'),
      (snapshot) => {
        setCodes(snapshot.val() ?? {});
        setError('');
      },
      () => {
        setCodes(null);
        setError('Venue access details are unavailable.');
      },
    );
  }, [enabled]);
  return enabled ? { codes, error } : { codes: {}, error: '' };
}
