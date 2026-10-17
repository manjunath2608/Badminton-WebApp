import { useAnnouncementStore } from '../stores/announcementStore';
import { Megaphone, Pin } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

interface AnnouncementBannerProps {
  tournamentId: string;
}

/** Latest announcement as a compact amber strip (read-only; composing lives on the Announcements page). */
export function AnnouncementBanner({ tournamentId }: AnnouncementBannerProps) {
  const { getLatestAnnouncement } = useAnnouncementStore();
  const latest = getLatestAnnouncement(tournamentId);

  if (!latest) return null;

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3" role="status">
      <div className="flex items-start gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100" aria-hidden="true">
          <Megaphone size={16} className="text-amber-700" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="type-caption flex flex-wrap items-center gap-x-2 text-amber-800">
            <span className="inline-flex items-center gap-1 font-semibold">
              {latest.isPinned ? (<><Pin size={12} aria-hidden="true" /> Pinned</>) : 'Announcement'}
            </span>
            <span>{formatDistanceToNow(new Date(latest.createdAt), { addSuffix: true })}</span>
            <span>from {latest.authorName}</span>
          </p>
          <p className="type-body mt-0.5 line-clamp-2 break-words text-amber-950">{latest.message}</p>
        </div>
      </div>
    </div>
  );
}
