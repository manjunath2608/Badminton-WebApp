import { useAnnouncementStore } from '../stores/announcementStore';
import { Megaphone, Pin } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

interface AnnouncementBannerProps {
  tournamentId: string;
}

export function AnnouncementBanner({ tournamentId }: AnnouncementBannerProps) {
  const { getLatestAnnouncement } = useAnnouncementStore();
  const latest = getLatestAnnouncement(tournamentId);

  if (!latest) return null;

  return (
    <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-900/20 p-3 sm:p-4">
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center shrink-0">
          <Megaphone size={16} className="text-amber-600 dark:text-amber-400" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <span className="text-xs font-medium text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
              {latest.isPinned ? (<><Pin size={11} /> Pinned</>) : 'Announcement'}
            </span>
            <span className="text-xs text-amber-500 dark:text-amber-500">
              {formatDistanceToNow(new Date(latest.createdAt), { addSuffix: true })}
            </span>
          </div>
          <p className="text-sm text-amber-900 dark:text-amber-100 leading-relaxed">{latest.message}</p>
          <p className="text-xs text-amber-500 dark:text-amber-500 mt-1">— {latest.authorName}</p>
        </div>
      </div>
    </div>
  );
}
