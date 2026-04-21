export type SkillTier = 'starter' | 'beginner_plus' | 'intermediate';
export type EventType = 'mens_doubles' | 'mixed_doubles' | 'womens_doubles';

export interface CategoryConfig {
  id: string;            // e.g. "starter-mens_doubles"
  skillTier: SkillTier;
  eventType: EventType;
  label: string;         // e.g. "Starter Men's Doubles"
  emoji: string;
  isActive: boolean;
}

/** All 9 possible tournament categories */
export const ALL_CATEGORIES: Omit<CategoryConfig, 'isActive'>[] = [
  // Starter (green)
  { id: 'starter-mens_doubles',       skillTier: 'starter',       eventType: 'mens_doubles',    label: "Starter Men's Doubles",         emoji: '🟢🚹' },
  { id: 'starter-mixed_doubles',      skillTier: 'starter',       eventType: 'mixed_doubles',   label: "Starter Mixed Doubles",         emoji: '🟢🔀' },
  { id: 'starter-womens_doubles',     skillTier: 'starter',       eventType: 'womens_doubles',  label: "Starter Women's Doubles",       emoji: '🟢🚺' },
  // Beginner Plus (blue)
  { id: 'beginner_plus-mens_doubles',   skillTier: 'beginner_plus', eventType: 'mens_doubles',  label: "Beginner+ Men's Doubles",       emoji: '🔵🚹' },
  { id: 'beginner_plus-mixed_doubles',  skillTier: 'beginner_plus', eventType: 'mixed_doubles', label: "Beginner+ Mixed Doubles",       emoji: '🔵🔀' },
  { id: 'beginner_plus-womens_doubles', skillTier: 'beginner_plus', eventType: 'womens_doubles',label: "Beginner+ Women's Doubles",     emoji: '🔵🚺' },
  // Intermediate (amber)
  { id: 'intermediate-mens_doubles',   skillTier: 'intermediate',  eventType: 'mens_doubles',   label: "Intermediate Men's Doubles",    emoji: '🟡🚹' },
  { id: 'intermediate-mixed_doubles',  skillTier: 'intermediate',  eventType: 'mixed_doubles',  label: "Intermediate Mixed Doubles",    emoji: '🟡🔀' },
  { id: 'intermediate-womens_doubles', skillTier: 'intermediate',  eventType: 'womens_doubles', label: "Intermediate Women's Doubles",  emoji: '🟡🚺' },
];

/** Helper: build a default categories array with all inactive */
export function buildDefaultCategories(): CategoryConfig[] {
  return ALL_CATEGORIES.map(c => ({ ...c, isActive: false }));
}

/** Format helpers */
export function formatSkillTier(tier: SkillTier): string {
  const map: Record<SkillTier, string> = {
    starter: 'Starter',
    beginner_plus: 'Beginner+',
    intermediate: 'Intermediate',
  };
  return map[tier];
}

export function formatEventType(type: EventType): string {
  const map: Record<EventType, string> = {
    mens_doubles: "Men's Doubles",
    mixed_doubles: "Mixed Doubles",
    womens_doubles: "Women's Doubles",
  };
  return map[type];
}
