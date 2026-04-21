export type SkillTier = 'beginner' | 'intermediate';
export type EventType = 'mens_doubles' | 'mixed_doubles' | 'womens_doubles';

export interface CategoryConfig {
  id: string;            // e.g. "beginner-mens_doubles"
  skillTier: SkillTier;
  eventType: EventType;
  label: string;         // e.g. "Beginner Men's Doubles"
  emoji: string;
  isActive: boolean;
}

/** All 6 possible tournament categories */
export const ALL_CATEGORIES: Omit<CategoryConfig, 'isActive'>[] = [
  { id: 'beginner-mens_doubles',    skillTier: 'beginner',      eventType: 'mens_doubles',    label: "Beginner Men's Doubles",       emoji: '🟢🚹' },
  { id: 'beginner-mixed_doubles',   skillTier: 'beginner',      eventType: 'mixed_doubles',   label: "Beginner Mixed Doubles",       emoji: '🟢🔀' },
  { id: 'beginner-womens_doubles',  skillTier: 'beginner',      eventType: 'womens_doubles',  label: "Beginner Women's Doubles",     emoji: '🟢🚺' },
  { id: 'intermediate-mens_doubles',  skillTier: 'intermediate', eventType: 'mens_doubles',   label: "Intermediate Men's Doubles",   emoji: '🟡🚹' },
  { id: 'intermediate-mixed_doubles', skillTier: 'intermediate', eventType: 'mixed_doubles',  label: "Intermediate Mixed Doubles",   emoji: '🟡🔀' },
  { id: 'intermediate-womens_doubles', skillTier: 'intermediate', eventType: 'womens_doubles', label: "Intermediate Women's Doubles", emoji: '🟡🚺' },
];

/** Helper: build a default categories array with all inactive */
export function buildDefaultCategories(): CategoryConfig[] {
  return ALL_CATEGORIES.map(c => ({ ...c, isActive: false }));
}

/** Format helpers */
export function formatSkillTier(tier: SkillTier): string {
  return tier === 'beginner' ? 'Beginner' : 'Intermediate';
}

export function formatEventType(type: EventType): string {
  const map: Record<EventType, string> = {
    mens_doubles: "Men's Doubles",
    mixed_doubles: "Mixed Doubles",
    womens_doubles: "Women's Doubles",
  };
  return map[type];
}
