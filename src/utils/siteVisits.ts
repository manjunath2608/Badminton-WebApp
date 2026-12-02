import { visitDay } from './visitPeriods';

let recordedDay = '';
let pending: Promise<boolean> | undefined;

export function recordSiteVisit() {
  if (
    !import.meta.env.PROD ||
    document.visibilityState !== 'visible' ||
    navigator.doNotTrack === '1' ||
    (navigator as Navigator & { globalPrivacyControl?: boolean })
      .globalPrivacyControl
  )
    return;
  const day = visitDay(new Date());
  if (recordedDay === day) return;
  if (!pending) {
    pending = fetch('/api/site-visits', {
      method: 'POST',
      credentials: 'omit',
      signal: AbortSignal.timeout(10000),
    })
      .then((response) => {
        if (response.ok) recordedDay = day;
        return response.ok;
      })
      .catch(() => false)
      .finally(() => {
        pending = undefined;
      });
  }
  return pending;
}
