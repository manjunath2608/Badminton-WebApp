export const adminFeatures = {
  sessions: ['Sessions & rosters', 'Create, edit and archive sessions, add players and prepare lineups. Cancellations also require payments.'],
  players: ['Player directory', 'Edit levels, remove players and restore directory entries.'],
  payments: ['Payments & balances', 'View the ledger, record payments and refunds, and adjust prepaid credit. All admins can see roster payment labels.'],
  shuttles: ['Shuttles', 'View and record shuttle counts. Trends also require statistics.'],
  statistics: ['Statistics', 'View participation, rankings and site visits. Cancellation reports also require payments.'],
} as const;
export const publicFeatures = {
  directory: ['Player directory & levels', 'Show the Players tab (skill-tier chart, session participation and directory) and level tags. Names remain on session rosters.'],
  statuses: ['Payment status', 'Separate paid and unpaid players. When off, everyone appears in one roster.'],
  balances: ['Prepaid balances', 'Show names and positive balances to anyone with the group link.'],
  codes: ['Entrance codes', 'Show the door code and copy button on each session.'],
  cancellations: ['Cancellation counts', 'Show who cancels most on the public Stats tab. Counts only, no payment details.'],
} as const;
export type AdminFlags = Partial<Record<keyof typeof adminFeatures, boolean>>;
export type PublicFlags = Partial<Record<keyof typeof publicFeatures, boolean>>;
export type Access = AdminFlags & PublicFlags;
export function accessKey(access: Access) {
  return Object.keys(access).filter(k => access[k as keyof Access] === false).sort().join(',');
}

export type WeeklySettings = {
  public?: PublicFlags;
  defaults?: AdminFlags;
  admins?: Record<string, AdminFlags>;
};
