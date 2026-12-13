import { onValue, ref } from 'firebase/database';
import { getFirebaseDatabase } from '../lib/firebase';

let release: (() => void) | undefined;

// Firebase shares active subscriptions for identical paths. Keep only the
// public board warm until the weekly route attaches its own listeners.
export function preloadWeekly() {
  const db = getFirebaseDatabase();
  if (!db || release) return;
  const subscriptions = ['weeklyClub', 'weeklyMoney/statuses', 'weeklyVenueAccess']
    .map(path => onValue(ref(db, path), () => {}));
  const timer = window.setTimeout(releaseWeeklyPreload, 15000);
  release = () => {
    window.clearTimeout(timer);
    for (const unsubscribe of subscriptions) unsubscribe();
    release = undefined;
  };
}

export function releaseWeeklyPreload() {
  release?.();
}
