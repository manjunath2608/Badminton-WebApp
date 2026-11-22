import { useEffect, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { getFirebaseDatabase } from '../lib/firebase';

export function useVenueAccess(enabled: boolean) {
  const [codes, setCodes] = useState<Record<string, string>>({});
  useEffect(() => {
    const db = getFirebaseDatabase();
    if (!db || !enabled) return;
    return onValue(
      ref(db, 'weeklyVenueAccess'),
      (snapshot) => {
        setCodes(snapshot.val() ?? {});
      },
      () => setCodes({}),
    );
  }, [enabled]);
  return enabled ? codes : {};
}
