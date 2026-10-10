import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SpectatorSectionNav } from '../SpectatorSectionNav';

describe('SpectatorSectionNav', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => cleanup());

  it('renders the given entries with counts only when positive', () => {
    render(<SpectatorSectionNav items={[{ key: 'live', label: 'Live', count: 2, live: true }, { key: 'results', label: 'Results', count: 0 }]} />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Live2', 'Results']);
  });

  it('renders nothing without entries', () => {
    const { container } = render(<SpectatorSectionNav items={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('scrolls to the section, instantly under reduced motion, without touching the hash', () => {
    const el = document.createElement('section');
    el.id = 'sp-results';
    document.body.appendChild(el);
    const scroll = vi.fn();
    el.scrollIntoView = scroll;
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
    const before = window.location.hash;
    render(<SpectatorSectionNav items={[{ key: 'live', label: 'Live' }, { key: 'results', label: 'Results' }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Results' }));
    expect(scroll).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' });
    expect(window.location.hash).toBe(before);
    expect(screen.getByRole('button', { name: 'Results' }).getAttribute('aria-current')).toBe('true');
    el.remove();
  });
});
