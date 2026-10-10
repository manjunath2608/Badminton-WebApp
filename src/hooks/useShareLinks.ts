import { useCallback, useMemo } from 'react';
import { useTournamentStore } from '../stores/tournamentStore';
import { useToastStore } from '../stores/toastStore';
import { buildPublicLinks, copyTextToClipboard, getPublicRootTournamentId, shareOrCopyLink } from '../utils/shareLinks';

/** Public links (always rooted at the parent event) plus copy/share actions with toasts. */
export function useShareLinks(tournamentId: string | undefined) {
  const tournaments = useTournamentStore((s) => s.tournaments);
  const addToast = useToastStore((s) => s.addToast);
  const tournament = tournamentId ? tournaments[tournamentId] : undefined;
  const rootId = tournamentId ? getPublicRootTournamentId(tournaments, tournamentId) : undefined;
  const rootName = (rootId && tournaments[rootId]?.name) || tournament?.name || 'Tournament';
  const links = useMemo(() => (rootId ? buildPublicLinks(rootId) : null), [rootId]);

  const copy = useCallback(async (url: string, message: string) => {
    const result = await copyTextToClipboard(url);
    addToast(result === 'copied' ? { type: 'success', message } : { type: 'error', message: 'Could not copy link' });
  }, [addToast]);

  const copySpectatorLink = useCallback(() => (links ? copy(links.follow, 'Spectator link copied') : undefined), [links, copy]);
  const copyRegistrationLink = useCallback(() => (links ? copy(links.join, 'Registration link copied') : undefined), [links, copy]);

  const share = useCallback(async () => {
    if (!links) return;
    const result = await shareOrCopyLink({ url: links.follow, title: rootName, text: `Follow ${rootName} live!` });
    if (result === 'copied') addToast({ type: 'success', message: 'Spectator link copied' });
    else if (result === 'failed') addToast({ type: 'error', message: 'Could not share link' });
  }, [links, rootName, addToast]);

  return { links, rootId, rootName, copy, copySpectatorLink, copyRegistrationLink, share };
}
