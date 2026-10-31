import { useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { ChevronDown, ChevronUp, Megaphone, Pin } from 'lucide-react';
import type { Announcement } from '../../types/announcement';
import { SectionHeading, cardSurface } from './SpectatorUi';

const PREVIEW = 3;

/** Organizer announcements: pinned first, then newest. Long lists fold behind "Show all". */
export function SpectatorAnnouncements({ announcements }: { announcements: Announcement[] }) {
  const [showAll, setShowAll] = useState(false);
  if (announcements.length === 0) return null;
  const sorted = [...announcements].sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || b.createdAt.localeCompare(a.createdAt));
  const visible = showAll ? sorted : sorted.slice(0, PREVIEW);
  return (
    <div>
      <SectionHeading title="Announcements" icon={Megaphone} count={announcements.length} />
      <ul className="space-y-2">
        {visible.map((a) => {
          const when = Date.parse(a.createdAt);
          return (
            <li key={a.id} className={`${cardSurface} flex gap-3 border-l-4 px-3 py-2.5 ${a.isPinned ? 'border-l-primary-600' : 'border-l-slate-300 dark:border-l-slate-600'}`}>
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-line break-words text-sm text-slate-900 dark:text-slate-100">{a.message}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-600 dark:text-slate-400">
                  {a.isPinned && <span className="inline-flex items-center gap-1 font-semibold text-primary-800 dark:text-primary-300"><Pin size={11} aria-hidden="true" />Pinned</span>}
                  <span>{a.authorName}</span>
                  {!Number.isNaN(when) && <span>{formatDistanceToNow(when, { addSuffix: true, includeSeconds: false })}</span>}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      {sorted.length > PREVIEW && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="mt-2 inline-flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-primary-800 hover:bg-primary-50 dark:text-primary-300 dark:hover:bg-slate-800"
        >
          {showAll ? <>Show fewer <ChevronUp size={15} aria-hidden="true" /></> : <>Show all {sorted.length} <ChevronDown size={15} aria-hidden="true" /></>}
        </button>
      )}
    </div>
  );
}
