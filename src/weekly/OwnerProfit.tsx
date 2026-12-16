import { useEffect, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { getFirebaseDatabase } from '../lib/firebase';
import type { Ledger } from './finance';
import type { Sessions } from './schedule';
import type { ShuttleLog } from './useShuttleLog';
import { ProfitReport, type CostRates } from './ProfitReport';

function validRates(value: CostRates | null): value is CostRates {
  const window = value?.contractWindow;
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  return !!value && !!window && Number.isInteger(window.weekday) && window.weekday >= 0 && window.weekday <= 6 &&
    clock.test(window.start) && clock.test(window.end) && window.start < window.end && [value.frescatiContract, value.frescatiOther, value.sollentuna, value.tube, value.perTube]
    .every(rate => Number.isFinite(rate) && rate > 0) && Number.isInteger(value.perTube) &&
    Array.isArray(value.contractCourts) && value.contractCourts.every(court => typeof court === 'string');
}

// Mounted only in the owner's Profit view. Rates are never bundled or cached.
export function OwnerProfit({ sessions, ledger, now, log }: {
  sessions: Sessions; ledger?: Ledger | null; now: number; log: ShuttleLog;
}) {
  const [rates, setRates] = useState<CostRates | null | undefined>();
  useEffect(() => {
    const db = getFirebaseDatabase();
    if (!db) return;
    return onValue(ref(db, 'weeklyOwnerRates'), snap => {
      const data = snap.val();
      setRates(validRates(data) ? data : null);
    }, () => setRates(null));
  }, []);
  if (log.error || rates === null || !getFirebaseDatabase())
    return <p role="alert" className="wk-panel">{log.error || 'Owner cost settings are unavailable. Check your access and reload.'}</p>;
  if (!rates || !log.usage || !ledger) return <p role="status">Loading costs and payments…</p>;
  return <ProfitReport sessions={sessions} ledger={ledger} now={now} usage={log.usage} rates={rates} />;
}
