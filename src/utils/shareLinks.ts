import type { Tournament } from '../types';

/**
 * Public spectator / registration / print links always address the root event.
 * Category child tournaments are published inside their parent's public snapshot
 * (publicTournaments/{parentId}), so a child id would load a partial or empty view.
 */
export function getPublicRootTournamentId(
  tournaments: Record<string, Tournament | undefined>,
  tournamentId: string,
): string {
  return tournaments[tournamentId]?.parentTournamentId || tournamentId;
}

/** Deployed origin + path (e.g. https://host/Badminton-WebApp/) without hash or query. */
export function getAppBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  return window.location.origin + window.location.pathname;
}

export interface PublicLinks {
  follow: string;
  join: string;
  print: string;
}

export function buildPublicLinks(rootTournamentId: string, baseUrl: string = getAppBaseUrl()): PublicLinks {
  const id = encodeURIComponent(rootTournamentId);
  return {
    follow: `${baseUrl}#/tournament/${id}/follow`,
    join: `${baseUrl}#/tournament/${id}/join`,
    print: `${baseUrl}#/tournament/${id}/print`,
  };
}

export type CopyResult = 'copied' | 'failed';

export async function copyTextToClipboard(text: string): Promise<CopyResult> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return 'copied';
    }
  } catch {
    // fall through to the legacy path (insecure context, permission denied)
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok ? 'copied' : 'failed';
  } catch {
    return 'failed';
  }
}

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/** Native share sheet when available, clipboard fallback otherwise. */
export async function shareOrCopyLink(payload: { url: string; title: string; text?: string }): Promise<ShareResult> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share(payload);
      return 'shared';
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return 'cancelled';
    }
  }
  return copyTextToClipboard(payload.url);
}
