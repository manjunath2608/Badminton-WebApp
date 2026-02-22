export interface Announcement {
  id: string;
  tournamentId: string;
  message: string;
  authorId: string;
  authorName: string;
  createdAt: string;
  isPinned: boolean;
}
