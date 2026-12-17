import { useEffect, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { getFirebaseDatabase } from '../lib/firebase';
import { accessKey, type Access } from './access';
import { completeStart, type WeeklyStart } from './weeklyStart';

// The caller remounts this hook when the account or workspace changes. Wait
// for both admin reads so a missing override never briefly grants access.
export function useWeeklyAccess(uid: string | undefined, owner: boolean, initial?: WeeklyStart) {
  const db = getFirebaseDatabase();
  const [access, setAccess] = useState<Access | null>(() =>
    owner || !db ? {} : initial?.access ?? null);
  const [seed, setSeed] = useState(initial);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!db || owner) return;
    let active = true;
    let synced: Access | undefined;
    const paths = uid ? ['defaults', 'admins/' + uid] : ['public'];
    const parts: Access[] = [];
    const subscriptions = paths.map((path, i) => onValue(ref(db, 'weeklyAccess/' + path), snapshot => {
      parts[i] = snapshot.val() ?? {};
      if (active && paths.every((_, index) => parts[index])) {
        const next = Object.assign({}, ...parts);
        synced = next;
        setSeed(previous => previous && accessKey(previous.access) === accessKey(next) ? previous : undefined);
        setAccess(next);
      }
    }, () => {
      if (active) setError('Unable to verify weekly permissions. Try again.');
    }));
    if (!uid && window.weeklyStart) {
      const request = window.weeklyStart;
      void request.then(data => {
        if (!active) return;
        if (completeStart(data) && (!synced || accessKey(synced) === accessKey(data.access))) {
          setSeed(data);
          setAccess(data.access);
        }
        if (window.weeklyStart === request) delete window.weeklyStart;
      });
    }
    return () => {
      active = false;
      subscriptions.forEach(stop => stop());
    };
  }, [db, owner, uid]);
  return { access, seed, error };
}
