export const APP_VERSION = '6.3.2';
export const BUILD_DATE = '2026-03-08';
export const CHANGELOG: { version: string; date: string; changes: string[] }[] = [
  {
    version: '6.3.2',
    date: '2026-03-08',
    changes: [
      'Inline team editing — click pencil icon to edit team name, player names, phone, and skill level',
      'Edit available to all roles (admin, editor, viewer)',
      'Fix duplicate match completion notifications — removed direct call, hook handles all notifications',
      'Improved notification messages — includes group name or knockout stage (e.g. "Group A — Team1 vs Team2 — Team1 won")',
    ],
  },
  {
    version: '6.3.1',
    date: '2026-03-07',
    changes: [
      'Full-page 3D background — consistent visual style across hero, content, and footer',
      'Frosted glass content area with backdrop blur for a cohesive parallax effect',
    ],
  },
  {
    version: '6.3.0',
    date: '2026-03-01',
    changes: [
      'Fix kill game shown for Best of 3 — now only appears for Best of 2 sets',
    ],
  },
  {
    version: '6.2.9',
    date: '2026-03-01',
    changes: [
      'Fix role updates not taking effect — live profile listener now handles partial RTDB data',
      'Profile listener always active even if initial profile creation failed',
      'Admin role changes now reflected in real-time without requiring page refresh',
    ],
  },
  {
    version: '6.2.8',
    date: '2026-03-01',
    changes: [
      'Fix profile sync crash — sanitize undefined values (photoURL, email) before Firebase write',
      'Email sign-up users now get their profile created correctly in RTDB',
    ],
  },
  {
    version: '6.2.7',
    date: '2026-03-01',
    changes: [
      'Improved profile sync error handling — detailed console logs for diagnosing RTDB issues',
      'Profile creation now retries with write if initial read fails',
    ],
  },
  {
    version: '6.2.6',
    date: '2026-03-01',
    changes: [
      'Viewers can no longer change court assignments in group stage',
      'Court management actions (release, maintenance, activate) hidden for viewers',
    ],
  },
  {
    version: '6.2.5',
    date: '2026-02-28',
    changes: [
      'Profile page works when RTDB profile is unavailable — falls back to Firebase Auth data',
      'Name, email, provider, and sign-out visible on Profile even without synced database profile',
      'Phone number and admin access request available from Profile without RTDB profile',
      'Warning banner shown when profile is not fully synced with database',
    ],
  },
  {
    version: '6.2.4',
    date: '2026-02-28',
    changes: [
      'Fix user controls not showing for logged-in users when RTDB profile is unavailable',
      'Profile button, sign-out, and notification bell now visible even if appUser is null',
      'Layout sidebar user card falls back to Firebase Auth user when RTDB profile missing',
      'Signed-in-as text on home page shows Firebase Auth name/email as fallback',
    ],
  },
  {
    version: '6.2.3',
    date: '2026-02-28',
    changes: [
      'Profile page accessible from tournament sidebar and mobile top bar',
      'Viewers can no longer edit or save scores — score buttons hidden for read-only users',
      'Fix display name missing after email sign-up — race condition with Firebase Auth resolved',
      'Score permission checks added to Group Stage, Knockout Bracket, and Knockout Round-Robin',
    ],
  },
  {
    version: '6.2.2',
    date: '2026-02-28',
    changes: [
      'Settings tab hidden from viewers and editors — only admins can see and access it',
      'Permission guard on Tournament Settings page — non-admins see Access Denied',
      'Admin request error handling improved — specific error messages instead of generic failure',
      'Duplicate admin request prevention — warns if a pending request already exists',
    ],
  },
  {
    version: '6.2.1',
    date: '2026-02-28',
    changes: [
      'Fix kill game not appearing in knockout stage when sets are tied 1-1',
      'Fix kill game not appearing in group stage for best-of-2 tournaments',
      'Removed incorrect total-points-equal check that blocked kill game display',
    ],
  },
  {
    version: '6.2.0',
    date: '2026-02-25',
    changes: [
      'Unified footer with 3D gradient background — organizers, about us, and dev signature in one section',
      'About Us section — community welcome message with contact info for new members',
      'Organizer contact links — clickable phone and email for Manjunath K and Nadia D',
      'Middle divider section with subtle 3D background between content and footer',
      'Two-column responsive layout — organizer photos left, about text right',
    ],
  },
  {
    version: '6.1.0',
    date: '2026-02-25',
    changes: [
      'Compact home page hero — logo moved to top-left, content visible without scrolling',
      'Streamlined header bar with brand, user controls, and sign-out in one row',
      'Hall of Fame page — clean podium-only view without stats clutter',
    ],
  },
  {
    version: '6.0.0',
    date: '2026-02-24',
    changes: [
      'Champions Hall of Fame — monthly tournament winners displayed with podium cards',
      'Tournament Type selection — Random Partner, Partner of Choice, Balanced Partner, or custom types',
      'Redesigned Leaderboard page with Hall of Fame + Leaderboard tabs',
      'Champions & Leaderboard button with golden gradient on home page',
      'Shuttle Smashers Organizers footer with organizer photos',
      'App developer signature — "Designed & Developed by Manjunath K"',
      'iOS PWA safe area fixes for notch/Dynamic Island and home indicator',
    ],
  },
  {
    version: '5.2.0',
    date: '2026-02-23',
    changes: [
      'Removed auto-admin — all new users get viewer role',
      'Admin request system — users can request admin access from Profile page',
      'Admin approval/denial in notification bell and User Management page',
      'Real-time role sync — approved users see role change instantly without refresh',
      'Updated info text for first admin setup via Firebase Console',
    ],
  },
  {
    version: '5.1.1',
    date: '2026-02-23',
    changes: [
      'Court Status control center — live NOW PLAYING / UP NEXT on dashboard',
      'Keyboard scoring — arrow keys for fast desktop score entry in all modals',
      '+/− buttons added to knockout scoring modals (previously input-only)',
      'Active set highlight ring in scoring modals',
      'Head-to-Head comparison — select two teams on stats page to see match history',
      'Expanded upcoming matches from 5 to 10 with court name display',
    ],
  },
  {
    version: '5.1.0',
    date: '2026-02-22',
    changes: [
      'Super 8 knockout format — Top 2 teams per group advance to quarter-finals',
      'Smart cross-pairing — group winners face runners-up from different groups',
      'Same-group teams placed on opposite bracket halves, can only meet in final',
      'Dynamic knockout format — auto-selects bracket mode for Super 8',
      'Fixed: Teams advancing setting was not being saved (always defaulted to 1)',
      'Fixed: Notification dropdown clipping in sidebar',
    ],
  },
  {
    version: '5.0.0',
    date: '2026-02-22',
    changes: [
      'Player skill categories — Beginner/Intermediate/Advanced badges on teams',
      'Spectator mobile view — replaces TV scoreboard with mobile-first live experience',
      'Live match tabs — Live, Standings, Schedule, Results views for spectators',
      'Follow-a-team — spectators can follow specific teams for personalized notifications',
      'Enhanced push notifications — per-type preferences, vibration, browser push support',
      'Auto match notifications — alerts when matches start or finish',
      'Fixed: Generate Bracket and Auto Generate Groups buttons now work correctly',
    ],
  },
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
      'First user auto-promoted to Admin (removed in v5.2.0)',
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
