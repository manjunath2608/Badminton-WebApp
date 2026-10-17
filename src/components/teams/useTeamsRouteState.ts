import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';

export type TeamsTab = 'teams' | 'inbox';

/**
 * Teams page state that deep links can preset:
 * `?view=requests|partners` opens the Inbox (and which inner view), `?view=teams` or no `view` opens
 * Teams, `?filter=unpaid` turns "Unpaid only" on. Link changes while the page is mounted (a
 * notification tapped on the Teams page) are applied once per distinct query string.
 */
export function useTeamsRouteState(canUseInbox: boolean) {
  const [searchParams] = useSearchParams();
  const rawView = searchParams.get('view');
  const inboxView: 'requests' | 'partners' | undefined = rawView === 'partners' ? 'partners' : rawView === 'requests' ? 'requests' : undefined;
  const linkedTab: TeamsTab = inboxView && canUseInbox ? 'inbox' : 'teams';
  const unpaidPreset = searchParams.get('filter') === 'unpaid';
  const key = searchParams.toString();

  const [tab, setTab] = useState<TeamsTab>(linkedTab);
  const [unpaidOnly, setUnpaidOnly] = useState(unpaidPreset);
  const [appliedKey, setAppliedKey] = useState(key);
  if (key !== appliedKey) {
    setAppliedKey(key);
    setTab(linkedTab);
    setUnpaidOnly(unpaidPreset);
  }

  return { tab, setTab, inboxView, unpaidOnly, setUnpaidOnly, unpaidPreset };
}
