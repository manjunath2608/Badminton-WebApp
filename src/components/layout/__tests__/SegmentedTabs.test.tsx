import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Inbox } from 'lucide-react';
import { SegmentedTabs, type SegmentedItem } from '../SegmentedTabs';

afterEach(() => cleanup());

type View = 'teams' | 'requests';
const two: SegmentedItem<View>[] = [{ key: 'teams', label: 'Teams' }, { key: 'requests', label: 'Inbox', count: 3, icon: Inbox }];

describe('SegmentedTabs', () => {
  it('is a labelled group of aria-pressed buttons', () => {
    render(<SegmentedTabs items={two} value="teams" onChange={() => {}} label="Teams view" />);
    const group = screen.getByRole('group', { name: 'Teams view' });
    expect(group).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Teams' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Inbox/ }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('calls onChange with the key and follows the controlled value', () => {
    const onChange = vi.fn();
    const { rerender } = render(<SegmentedTabs items={two} value="teams" onChange={onChange} label="v" />);
    fireEvent.click(screen.getByRole('button', { name: /Inbox/ }));
    expect(onChange).toHaveBeenCalledWith('requests');
    rerender(<SegmentedTabs items={two} value="requests" onChange={onChange} label="v" />);
    expect(screen.getByRole('button', { name: /Inbox/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Teams' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('<= 3 visible items: equal-width 44px segmented control', () => {
    render(<SegmentedTabs items={two} value="teams" onChange={() => {}} label="v" className="extra" />);
    const group = screen.getByRole('group');
    expect(group.className).toContain('grid-cols-2');
    expect(group.className).toContain('rounded-lg');
    expect(group.className).toContain('bg-slate-100');
    expect(group.className).toContain('p-1');
    expect(group.className).toContain('extra');
    const selected = screen.getByRole('button', { name: 'Teams' });
    expect(selected.className).toContain('min-h-11');
    expect(selected.className).toContain('bg-white');
    expect(selected.className).toContain('shadow-sm');
  });

  it('renders an amber count pill', () => {
    render(<SegmentedTabs items={two} value="teams" onChange={() => {}} label="v" />);
    const pill = screen.getByTestId('segment-count-requests');
    expect(pill.textContent).toBe('3');
    expect(pill.className).toContain('bg-amber-100');
    expect(screen.queryByTestId('segment-count-teams')).toBeNull();
  });

  it('hidden items are not rendered and do not count toward the layout threshold', () => {
    const items: SegmentedItem<string>[] = [
      { key: 'a', label: 'A' }, { key: 'b', label: 'B' }, { key: 'c', label: 'C' }, { key: 'd', label: 'D', hidden: true },
    ];
    render(<SegmentedTabs items={items} value="a" onChange={() => {}} label="v" />);
    expect(screen.queryByRole('button', { name: 'D' })).toBeNull();
    expect(screen.getByRole('group').className).toContain('grid-cols-3');
  });

  it('> 3 visible items: scrollable chips in a HorizontalScroller, still a pressed group', () => {
    const items: SegmentedItem<string>[] = ['a', 'b', 'c', 'd'].map((k) => ({ key: k, label: k.toUpperCase() }));
    render(<SegmentedTabs items={items} value="b" onChange={() => {}} label="Groups" />);
    const group = screen.getByRole('group', { name: 'Groups' });
    expect(group.className).not.toContain('grid-cols');
    expect(group.parentElement?.className).toContain('overflow-x-auto');
    expect(screen.getByRole('button', { name: 'B' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'B' }).className).toContain('bg-primary-600');
    expect(screen.getByRole('button', { name: 'A' }).className).toContain('min-h-11');
  });

  it('buttons are real focusable <button type="button"> elements (Enter / Space activate natively)', () => {
    render(<SegmentedTabs items={two} value="teams" onChange={() => {}} label="v" />);
    const button = screen.getByRole('button', { name: /Inbox/ });
    expect(button.getAttribute('type')).toBe('button');
    button.focus();
    expect(document.activeElement).toBe(button);
  });
});
