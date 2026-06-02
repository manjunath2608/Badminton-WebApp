// ── Tourny Style: Categories are now user-named (free-form) ──
// Skill tier is an optional cosmetic tag (color / badge), not a structural axis.

import type { TournamentFormat, TournamentSettings } from './tournament';

export type SkillTier = 'starter' | 'beginner_plus' | 'intermediate' | 'open';

// Legacy event-type axis kept for back-compat reads only — not used in new flow.
export type EventType = 'mens_doubles' | 'mixed_doubles' | 'womens_doubles';

export type CategoryTournamentSettings = Partial<Omit<TournamentSettings, 'knockoutSettings'>> & {
  knockoutSettings?: Partial<NonNullable<TournamentSettings['knockoutSettings']>>;
};

export interface CategoryConfig {
  id: string;             // unique (uuid-ish or namespaced legacy id)
  name?: string;          // user-named, e.g. "Mixed Doubles", "Men's A" (preferred)
  skillTier?: SkillTier;  // optional cosmetic tag
  startTime?: string;     // optional category start time (HH:mm) for Tourny Style schedules
  endTime?: string;       // optional category end time (HH:mm) for Tourny Style schedules
  isActive: boolean;
  format?: TournamentFormat;
  numberOfCourts?: number;
  courtNames?: string[];
  settings?: CategoryTournamentSettings;

  // ── Legacy fields (read-only; v7.0–v7.2 tournaments) ──
  eventType?: EventType;
  label?: string;         // legacy display label
  emoji?: string;         // legacy emoji
}

/** Get the display label for a category — prefers user `name`, falls back to legacy `label`. */
export function categoryDisplayName(c: CategoryConfig): string {
  return c.name?.trim() || c.label || 'Untitled Category';
}

/** Skill tier display label */
export function formatSkillTier(tier?: SkillTier): string {
  if (!tier) return '';
  const map: Record<SkillTier, string> = {
    starter: 'Starter',
    beginner_plus: 'Beginner+',
    intermediate: 'Intermediate',
    open: 'Open',
  };
  return map[tier];
}

/** Legacy event-type display (back-compat reads only) */
export function formatEventType(type: EventType): string {
  const map: Record<EventType, string> = {
    mens_doubles: "Men's Doubles",
    mixed_doubles: "Mixed Doubles",
    womens_doubles: "Women's Doubles",
  };
  return map[type];
}

/** Stable id for a new user-named category */
export function makeCategoryId(): string {
  return `cat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Pre-baked category templates for quick-add (Tourny Style category editor) */
export const CATEGORY_QUICK_ADD: { name: string; skillTier?: SkillTier }[] = [
  { name: "Men's Doubles" },
  { name: "Mixed Doubles" },
  { name: "Women's Doubles" },
  { name: "Open Doubles", skillTier: 'open' },
  { name: "Starter Men's Doubles", skillTier: 'starter' },
  { name: "Starter Mixed Doubles", skillTier: 'starter' },
  { name: "Beginner+ Men's Doubles", skillTier: 'beginner_plus' },
  { name: "Beginner+ Mixed Doubles", skillTier: 'beginner_plus' },
  { name: "Intermediate Men's Doubles", skillTier: 'intermediate' },
  { name: "Intermediate Mixed Doubles", skillTier: 'intermediate' },
];
