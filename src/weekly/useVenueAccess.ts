import { useEffect, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { getFirebaseDatabase } from '../lib/firebase';

export function useVenueAccess() {
  const [codes, setCodes] = useState<Record<string, string> | null>(() => getFirebaseDatabase() ? null : {});
  const [error, setError] = useState('');
  useEffect(() => {
    const db = getFirebaseDatabase();
    if (!db) return;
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
  }, []);
  return { codes, error };
}
