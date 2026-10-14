import { useParams } from 'react-router-dom';
import { useAnnouncementStore } from '../stores/announcementStore';
import { useAuth } from '../components/AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import { Card, CardHeader } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { IconButton } from '../components/common/IconButton';
import { EmptyState } from '../components/common/EmptyState';
import { Badge } from '../components/common/Badge';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { Megaphone, Pin, PinOff, Trash2, Send } from 'lucide-react';
import { useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { useToastStore } from '../stores/toastStore';

export function AnnouncementsPage() {
  const { id: tournamentId } = useParams<{ id: string }>();
  const { appUser } = useAuth();
  const { canPostAnnouncements } = usePermissions();
  const { getAnnouncementsByTournament, addAnnouncement, deleteAnnouncement, togglePin } = useAnnouncementStore();
  const addToast = useToastStore((s) => s.addToast);

  const [message, setMessage] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  if (!tournamentId) return null;

  const announcements = getAnnouncementsByTournament(tournamentId);

  const handlePost = () => {
    if (!message.trim() || !appUser) return;
    addAnnouncement({
      tournamentId,
      message: message.trim(),
      authorId: appUser.uid,
      authorName: appUser.displayName || appUser.email || 'Organizer',
      isPinned: false,
    });
    setMessage('');
    addToast({ type: 'success', message: 'Announcement posted!' });
  };

  const handleDelete = () => {
    if (!deleteId) return;
    deleteAnnouncement(deleteId);
    setDeleteId(null);
    addToast({ type: 'success', message: 'Announcement deleted' });
  };

  const handleTogglePin = (id: string) => {
    togglePin(id);
    const ann = announcements.find(a => a.id === id);
    addToast({ type: 'info', message: ann?.isPinned ? 'Unpinned announcement' : 'Pinned announcement' });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Broadcasts"
        title="Announcements"
        description="Post match-day updates, pin important notes, and keep participants aligned."
        icon={Megaphone}
        meta={<HeaderChip>{announcements.length} announcement{announcements.length === 1 ? '' : 's'}</HeaderChip>}
      />

      {/* Post form — owner/admin only */}
      {canPostAnnouncements && (
        <Card>
          <CardHeader title="Post Announcement" subtitle="Broadcast a message to all tournament participants" />
          <div className="flex flex-col gap-3 sm:flex-row">
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Type your announcement..."
              rows={2}
              aria-label="Announcement message"
              className="min-h-24 flex-1 resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition-all focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:focus:ring-primary-900/40"
            />
            <Button onClick={handlePost} disabled={!message.trim()} className="w-full sm:w-auto sm:self-end">
              <Send size={16} /> Post
            </Button>
          </div>
        </Card>
      )}

      {/* Announcement list */}
      {announcements.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="No announcements yet"
          description={canPostAnnouncements ? 'Post an announcement to keep participants informed.' : 'Announcements from the organizer will appear here.'}
        />
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => (
            <Card key={a.id} className={a.isPinned ? 'border-amber-200 dark:border-amber-800 bg-amber-50/30 dark:bg-amber-900/10' : ''}>
              <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${a.isPinned ? 'bg-amber-100 dark:bg-amber-900/40' : 'bg-slate-100 dark:bg-slate-700'}`}>
                  <Megaphone size={16} className={a.isPinned ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'} />
                </div>
                <div className="min-w-0 flex-1 basis-0">
                  <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">{a.authorName}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDistanceToNow(new Date(a.createdAt), { addSuffix: true })}
                    </span>
                    {a.isPinned && <Badge variant="warning" size="sm">📌 Pinned</Badge>}
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800 dark:text-slate-200">{a.message}</p>
                </div>

                {/* Owner/admin actions */}
                {canPostAnnouncements && (
                  <div className="flex w-full shrink-0 items-center justify-end gap-2 border-t border-slate-100 pt-2 sm:w-auto sm:gap-1 sm:border-0 sm:pt-0 dark:border-slate-700">
                    <IconButton
                      size="sm"
                      variant="outline"
                      onClick={() => handleTogglePin(a.id)}
                      className="hover:text-amber-600 sm:border-transparent sm:bg-transparent"
                      title={a.isPinned ? 'Unpin' : 'Pin'}
                      aria-label={a.isPinned ? 'Unpin announcement' : 'Pin announcement'}
                    >
                      {a.isPinned ? <PinOff size={18} aria-hidden="true" /> : <Pin size={18} aria-hidden="true" />}
                    </IconButton>
                    <IconButton
                      size="sm"
                      variant="outline"
                      onClick={() => setDeleteId(a.id)}
                      className="hover:border-red-200 hover:bg-red-50 hover:text-red-600 sm:border-transparent sm:bg-transparent"
                      title="Delete"
                      aria-label="Delete announcement"
                    >
                      <Trash2 size={18} aria-hidden="true" />
                    </IconButton>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        isOpen={!!deleteId}
        title="Delete Announcement"
        message="This announcement will be permanently removed."
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
