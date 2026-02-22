export const APP_VERSION = '4.0.0';
export const BUILD_DATE = '2026-02-22';
export const CHANGELOG: { version: string; date: string; changes: string[] }[] = [
  {
    version: '4.0.0',
    date: '2026-02-22',
    changes: [
      'Global player leaderboard across all tournaments',
      'Tournament announcements system with pinning',
      'Input validation & error prevention on all forms',
      'Confirm dialogs on destructive actions',
      'Export & share results via email/WhatsApp/CSV',
      'Dark mode toggle on all standalone pages',
      'Tournament duplication from past events',
      'Loading skeletons for smoother experience',
      'Code splitting & lazy loading for faster loads',
      'Automated test suite with 63 unit tests',
    ],
  },
  {
    version: '3.0.0',
    date: '2026-02-22',
    changes: [
      'User authentication - Google sign-in & email/password',
      'Role-based permissions - Admin, Editor, Viewer',
      'User management dashboard for admins',
      'Profile page with role info & permissions',
      'Route protection - login required for management',
      'Spectator views remain public (scoreboard, print)',
      'First user auto-promoted to Admin',
    ],
  },
  {
    version: '2.0.0',
    date: '2026-02-22',
    changes: [
      'PWA support - install as app, works offline',
      'Live Scoreboard - spectator view for big screens',
      'Print-ready bracket & schedule with QR codes',
      'Undo/revert score changes with full history',
      'Browser notifications & audio alerts',
      'Multi-device conflict resolution',
      'Tournament history & archives',
      'Swipe gestures for mobile scoring',
      'Tournament sharing via link & QR code',
      'Version tracking system',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-02-20',
    changes: [
      'Initial release - Shuttle Smashers Tournament',
      'Group stage with round-robin matches',
      'Knockout bracket and round-robin formats',
      'Kill game scoring system',
      'Dark mode support',
      'Firebase real-time sync',
      'Manual and auto group assignment',
    ],
  },
];
