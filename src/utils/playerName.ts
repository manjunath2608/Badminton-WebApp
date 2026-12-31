/**
 * One canonical display form for a player name, applied on every save so
 * "nishanth", "NISHANTH" and " Nishanth " are stored — and shown — as the
 * same person. Identity matching stays case-insensitive (normalizeName /
 * playerKey / normalizePlayerName); this only fixes the stored spelling.
 *
 * Rules: trim, collapse whitespace, title-case each word segment split by
 * hyphens/apostrophes ("mary-jane o'brien" -> "Mary-Jane O'Brien").
 * Short all-caps tokens (initials/acronyms like "AJ", "PK") and mixed-case
 * names with internal capitals ("McDonald", "DeSilva") are preserved.
 */
export function canonicalPlayerName(name: string): string {
  const cleaned = name.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return cleaned
    .split(' ')
    .map((word) =>
      word
        .split(/([-'])/)
        .map((part) => {
          if (part === '-' || part === "'") return part;
          if (!part) return part;
          const letters = part.replace(/[^\p{L}]/gu, '');
          // Preserve initials/acronyms ("AJ") and intentional internal
          // capitals ("McDonald"); title-case everything else.
          if (letters.length > 1 && letters.length <= 3 && letters === letters.toLocaleUpperCase('sv')) return part;
          if (/\p{Ll}\p{Lu}/u.test(part)) return part;
          const lower = part.toLocaleLowerCase('sv');
          return lower.charAt(0).toLocaleUpperCase('sv') + lower.slice(1);
        })
        .join(''),
    )
    .join(' ');
}
