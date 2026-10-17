import { useParams } from 'react-router-dom';
import { useAnnouncementStore } from '../stores/announcementStore';
import { useAuth } from '../components/AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import { Card } from '../components/common/Card';
import { PageContainer, SectionCard } from '../components/layout/index';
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
    <PageContainer width="form">
      <PageHeader
        title="Announcements"
        description="Post match-day updates and pin important notes."
        meta={<HeaderChip>{announcements.length} announcement{announcements.length === 1 ? '' : 's'}</HeaderChip>}
      />

      {/* Composer: owner / admin / editor only (canPostAnnouncements) */}
      {canPostAnnouncements && (
        <SectionCard title="Post Announcement" description="Shown to everyone following the tournament.">
          <div className="space-y-3">
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Type your announcement..."
              rows={3}
              aria-label="Announcement message"
              className="min-h-24 w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base outline-none transition-colors focus:border-primary-500 focus:ring-2 focus:ring-primary-100 sm:text-sm"
            />
            <Button size="lg" onClick={handlePost} disabled={!message.trim()} className="w-full sm:w-auto">
              <Send size={16} aria-hidden="true" /> Post
            </Button>
          </div>
        </SectionCard>
      )}

      {/* Announcement list */}
      {announcements.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="No announcements yet"
          description={canPostAnnouncements ? 'Post an announcement to keep participants informed.' : 'Announcements from the organizer will appear here.'}
        />
      ) : (
        <ul className="space-y-3">
          {announcements.map((a) => (
            <li key={a.id}>
              <Card padding={false} className={`p-4 ${a.isPinned ? 'border-amber-200 bg-amber-50/40' : ''}`}>
                <div className="flex items-start gap-3">
                  <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${a.isPinned ? 'bg-amber-100' : 'bg-slate-100'}`}>
                    <Megaphone size={16} className={a.isPinned ? 'text-amber-700' : 'text-slate-500'} aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-xs font-semibold text-slate-700">{a.authorName}</span>
                      <span className="type-caption">
                        {formatDistanceToNow(new Date(a.createdAt), { addSuffix: true })}
                      </span>
                      {a.isPinned && <Badge variant="warning" size="sm">Pinned</Badge>}
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800">{a.message}</p>
                  </div>
                  {canPostAnnouncements && (
                    <div className="flex shrink-0 items-center gap-1">
                      <IconButton
                        variant="ghost"
                        onClick={() => handleTogglePin(a.id)}
                        className="hover:text-amber-700"
                        title={a.isPinned ? 'Unpin' : 'Pin'}
                        aria-label={a.isPinned ? 'Unpin announcement' : 'Pin announcement'}
                      >
                        {a.isPinned ? <PinOff size={18} aria-hidden="true" /> : <Pin size={18} aria-hidden="true" />}
                      </IconButton>
                      <IconButton
                        variant="danger"
                        onClick={() => setDeleteId(a.id)}
                        title="Delete"
                        aria-label="Delete announcement"
                      >
                        <Trash2 size={18} aria-hidden="true" />
                      </IconButton>
                    </div>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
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
    </PageContainer>
  );
}
