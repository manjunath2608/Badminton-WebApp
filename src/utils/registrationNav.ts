/**
 * Router state passed from the spectator page to the public registration page so a visitor lands
 * on the right choice: a preselected category, the "no partner yet" form, or the rules section.
 */
export interface RegistrationLinkState {
  registerCategoryId?: string;
  registerSolo?: boolean;
  scrollTo?: string;
}

export function readRegistrationLinkState(state: unknown): RegistrationLinkState {
  if (!state || typeof state !== 'object') return {};
  const raw = state as Record<string, unknown>;
  return {
    ...(typeof raw.registerCategoryId === 'string' && raw.registerCategoryId ? { registerCategoryId: raw.registerCategoryId } : {}),
    ...(raw.registerSolo === true ? { registerSolo: true } : {}),
    ...(typeof raw.scrollTo === 'string' && raw.scrollTo ? { scrollTo: raw.scrollTo } : {}),
  };
}
