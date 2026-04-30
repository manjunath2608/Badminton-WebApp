import { describe, expect, it } from 'vitest';

const DERIVED_SELECTOR_PATTERN = /use[A-Za-z]+Store\s*\(\s*\(\s*([A-Za-z_$][\w$]*)\s*\)\s*=>\s*\1\.get[A-Z][A-Za-z0-9_$]*\s*\(/g;

const sourceFiles = {
  ...import.meta.glob('../../components/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../../hooks/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../../pages/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;

describe('Zustand selector safety', () => {
  it('does not call derived getters inside store selectors', () => {
    const offenders = Object.entries(sourceFiles)
      .flatMap(([file, source]) => {
        DERIVED_SELECTOR_PATTERN.lastIndex = 0;
        return Array.from(source.matchAll(DERIVED_SELECTOR_PATTERN), (match) => `${file}:${match.index}`);
      });

    expect(offenders).toEqual([]);
  });
});
