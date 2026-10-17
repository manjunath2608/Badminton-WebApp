import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CalendarClock } from 'lucide-react';
import { SummaryStrip } from '../SummaryStrip';
import { Button } from '../../common/Button';

afterEach(() => cleanup());

describe('SummaryStrip', () => {
  it('shows the label above the value in a 48px bordered row', () => {
    const { container } = render(<SummaryStrip icon={CalendarClock} label="Registration" value="Open · closes 28 Oct" />);
    const strip = container.firstChild as HTMLElement;
    expect(strip.className).toContain('min-h-12');
    expect(strip.className).toContain('rounded-lg');
    expect(strip.className).toContain('border');
    expect(strip.className).toContain('bg-white');
    const label = screen.getByText('Registration');
    const value = screen.getByText('Open · closes 28 Oct');
    expect(label.className).toContain('type-caption');
    // label precedes value in document order
    expect(label.compareDocumentPosition(value) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders the action on the right', () => {
    render(<SummaryStrip label="L" value="V" action={<Button size="sm">Edit</Button>} />);
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
  });

  it('`to` turns the whole row into a router link', () => {
    render(<MemoryRouter><SummaryStrip label="Payments" value="5 of 8 paid" to="/tournament/t1/registration?view=teams&filter=unpaid" /></MemoryRouter>);
    const link = screen.getByRole('link', { name: /Payments/ });
    expect(link.getAttribute('href')).toBe('/tournament/t1/registration?view=teams&filter=unpaid');
    expect(link.className).toContain('min-h-12');
  });

  it('exposes the status as a dot plus screen-reader text', () => {
    render(<SummaryStrip label="Payments" value="v" status="attention" />);
    expect((document.querySelector('[data-status]') as HTMLElement).className).toContain('bg-amber-500');
    expect(screen.getByText(/Needs attention/).className).toContain('sr-only');
  });

  it('shows no status dot when status is omitted', () => {
    render(<SummaryStrip label="L" value="v" />);
    expect(document.querySelector('[data-status]')).toBeNull();
  });
});
