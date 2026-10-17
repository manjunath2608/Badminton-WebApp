import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { AccordionSection } from '../AccordionSection';

afterEach(() => cleanup());

describe('AccordionSection', () => {
  it('wires the header button, panel region and ids', () => {
    render(<AccordionSection id="event" title="Event" summary="Autumn Open · Kista"><input aria-label="Name" /></AccordionSection>);
    const button = screen.getByRole('button', { name: /Event/ });
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('aria-controls')).toBe('event-panel');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.className).toContain('min-h-14');
    expect(button.parentElement?.tagName).toBe('H3');
    const panel = document.getElementById('event-panel') as HTMLElement;
    expect(panel.getAttribute('role')).toBe('region');
    expect(panel.getAttribute('aria-labelledby')).toBe(button.id);
    expect(document.getElementById('event')?.tagName).toBe('SECTION');
    expect(screen.getByText('Autumn Open · Kista')).toBeTruthy();
  });

  it('starts collapsed by default and toggles aria-expanded / hidden on click', () => {
    render(<AccordionSection id="a" title="Alpha"><p>content</p></AccordionSection>);
    const button = screen.getByRole('button', { name: /Alpha/ });
    const panel = document.getElementById('a-panel') as HTMLElement;
    expect(panel.hidden).toBe(true);
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hidden).toBe(false);
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hidden).toBe(true);
  });

  it('defaultOpen starts expanded', () => {
    render(<AccordionSection id="a" title="Alpha" defaultOpen><p>content</p></AccordionSection>);
    expect(screen.getByRole('button', { name: /Alpha/ }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('region', { name: /Alpha/ })).toBeTruthy();
  });

  it('keeps children MOUNTED (and their unsaved state) while collapsed', () => {
    render(<AccordionSection id="a" title="Alpha"><label>Registration closes<input defaultValue="" /></label></AccordionSection>);
    const input = screen.getByLabelText('Registration closes') as HTMLInputElement; // found although collapsed
    fireEvent.change(input, { target: { value: 'typed' } });
    const button = screen.getByRole('button', { name: /Alpha/ });
    fireEvent.click(button);
    fireEvent.click(button);
    expect((screen.getByLabelText('Registration closes') as HTMLInputElement).value).toBe('typed');
    expect(screen.getByLabelText('Registration closes')).toBe(input);
  });

  it('hidden panels are not exposed as regions to assistive tech', () => {
    render(<AccordionSection id="a" title="Alpha"><p>content</p></AccordionSection>);
    expect(screen.queryByRole('region', { name: /Alpha/ })).toBeNull();
  });

  it('supports controlled mode and reports changes', () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(<AccordionSection id="a" title="Alpha" open={false} onOpenChange={onOpenChange}><p>c</p></AccordionSection>);
    const button = screen.getByRole('button', { name: /Alpha/ });
    fireEvent.click(button);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(button.getAttribute('aria-expanded')).toBe('false'); // parent has not accepted yet
    rerender(<AccordionSection id="a" title="Alpha" open onOpenChange={onOpenChange}><p>c</p></AccordionSection>);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(button);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('works inside a parent that owns the state', () => {
    function Host() {
      const [open, setOpen] = useState(false);
      return <AccordionSection id="a" title="Alpha" open={open} onOpenChange={setOpen}><p>c</p></AccordionSection>;
    }
    render(<Host />);
    const button = screen.getByRole('button', { name: /Alpha/ });
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('shows header actions only while open', () => {
    render(<AccordionSection id="a" title="Alpha" actions={<button type="button">Save window</button>}><p>c</p></AccordionSection>);
    expect(screen.queryByRole('button', { name: 'Save window' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Alpha/ }));
    expect(screen.getByRole('button', { name: 'Save window' })).toBeTruthy();
  });

  it('renders the status dot colour and screen-reader text', () => {
    const { rerender } = render(<AccordionSection id="a" title="Alpha" status="attention"><p>c</p></AccordionSection>);
    const dot = () => document.querySelector('[data-status]') as HTMLElement;
    expect(dot().className).toContain('bg-amber-500');
    expect(screen.getByText('Needs attention').className).toContain('sr-only');
    rerender(<AccordionSection id="a" title="Alpha" status="ok"><p>c</p></AccordionSection>);
    expect(dot().className).toContain('bg-emerald-500');
    rerender(<AccordionSection id="a" title="Alpha" status="problem"><p>c</p></AccordionSection>);
    expect(dot().className).toContain('bg-red-500');
    rerender(<AccordionSection id="a" title="Alpha"><p>c</p></AccordionSection>);
    expect(dot().className).toContain('bg-slate-300');
    expect(screen.queryByText('Needs attention')).toBeNull();
  });

  it('scrollIntoViewOnOpen scrolls an open section into view, default does not', () => {
    const scrollIntoView = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      render(<AccordionSection id="a" title="Alpha" defaultOpen><p>c</p></AccordionSection>);
      expect(scrollIntoView).not.toHaveBeenCalled();
      cleanup();
      render(<AccordionSection id="b" title="Beta" defaultOpen scrollIntoViewOnOpen><p>c</p></AccordionSection>);
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it('the header is a focusable native button (Enter / Space activate it in browsers)', () => {
    render(<AccordionSection id="a" title="Alpha"><p>c</p></AccordionSection>);
    const button = screen.getByRole('button', { name: /Alpha/ });
    button.focus();
    expect(document.activeElement).toBe(button);
    expect(button.tabIndex).toBe(0);
  });
});
