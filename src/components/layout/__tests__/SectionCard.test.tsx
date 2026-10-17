import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { SectionCard } from '../SectionCard';
import { Button } from '../../common/Button';

afterEach(() => cleanup());

describe('SectionCard', () => {
  it('is a labelled section with an h3 title and description', () => {
    render(<SectionCard id="reg" title="Registered Pairs" description="Everyone signed up"><p>body</p></SectionCard>);
    const section = screen.getByRole('region', { name: 'Registered Pairs' });
    expect(section.id).toBe('reg');
    const heading = screen.getByRole('heading', { level: 3, name: 'Registered Pairs' });
    expect(heading.className).toContain('type-section-title');
    expect(screen.getByText('Everyone signed up').className).toContain('type-body');
    expect(screen.getByText('body')).toBeTruthy();
  });

  it('works without an id (generated label id)', () => {
    render(<SectionCard title="No id"><p>x</p></SectionCard>);
    expect(screen.getByRole('region', { name: 'No id' })).toBeTruthy();
  });

  it('puts actions in an ActionRow (equal pairs on phones, right aligned from sm)', () => {
    render(<SectionCard title="T" actions={<><Button size="sm">Auto Seed</Button><Button size="sm">Shuffle</Button></>}><p>x</p></SectionCard>);
    const row = screen.getByRole('button', { name: 'Auto Seed' }).parentElement as HTMLElement;
    expect(row.hasAttribute('data-action-row')).toBe(true);
    expect(row.parentElement?.className).toContain('sm:w-auto');
    expect(screen.getByRole('button', { name: 'Shuffle' })).toBeTruthy();
  });

  it('tones tint border and background only (never the text)', () => {
    const { container } = render(<SectionCard title="T" tone="warning"><p>x</p></SectionCard>);
    const card = container.querySelector('section > div') as HTMLElement;
    expect(card.className).toContain('border-amber-200');
    expect(card.className).toContain('bg-amber-50');
    expect(card.className).not.toMatch(/(^|\s)text-/);
  });

  it('padded=false removes the card padding for edge-to-edge content', () => {
    const { container } = render(<><SectionCard title="A"><p>a</p></SectionCard><SectionCard title="B" padded={false}><p>b</p></SectionCard></>);
    const [padded, flush] = Array.from(container.querySelectorAll('section > div')) as HTMLElement[];
    expect(padded.className).toContain('p-4');
    expect(flush.className).not.toContain('p-4 sm:p-6');
  });
});
