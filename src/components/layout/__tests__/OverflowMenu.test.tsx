import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Download, Trash2 } from 'lucide-react';
import { OverflowMenu, type OverflowItem } from '../OverflowMenu';

afterEach(() => cleanup());

const renderMenu = (items: OverflowItem[], label?: string) => render(<MemoryRouter><OverflowMenu items={items} label={label} /></MemoryRouter>);

describe('OverflowMenu', () => {
  it('renders a labelled 44px button and keeps the sheet closed until opened', () => {
    renderMenu([{ key: 'a', label: 'Export CSV' }]);
    const button = screen.getByRole('button', { name: 'More actions' });
    expect(button.className).toContain('h-11');
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens a sheet titled with the label and 48px rows', () => {
    renderMenu([{ key: 'a', label: 'Export CSV', icon: Download }], 'Team actions');
    fireEvent.click(screen.getByRole('button', { name: 'Team actions' }));
    const dialog = screen.getByRole('dialog', { name: 'Team actions' });
    expect(dialog).toBeTruthy();
    const row = screen.getByRole('button', { name: 'Export CSV' });
    expect(row.className).toContain('min-h-12');
    expect(screen.getByRole('button', { name: 'Team actions' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('selecting an item calls onSelect and closes the sheet', () => {
    const onSelect = vi.fn();
    renderMenu([{ key: 'a', label: 'Export CSV', onSelect }]);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('drops hidden items and renders nothing when every item is hidden', () => {
    const { container, unmount } = renderMenu([{ key: 'a', label: 'Secret', hidden: true }, { key: 'b', label: 'Visible' }]);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.queryByText('Secret')).toBeNull();
    expect(screen.getByText('Visible')).toBeTruthy();
    unmount();

    const empty = renderMenu([{ key: 'a', label: 'Secret', hidden: true }]);
    expect(empty.container.firstChild).toBeNull();
    expect(container).toBeTruthy();
    expect(renderMenu([]).container.firstChild).toBeNull();
  });

  it('disabled items cannot be selected', () => {
    const onSelect = vi.fn();
    renderMenu([{ key: 'a', label: 'Locked', onSelect, disabled: true }]);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const row = screen.getByRole('button', { name: 'Locked' }) as HTMLButtonElement;
    expect(row.disabled).toBe(true);
    fireEvent.click(row);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('renders internal hrefs as router links and external hrefs as new-tab anchors', () => {
    renderMenu([
      { key: 'a', label: 'Open Share', href: '/tournament/t1/share' },
      { key: 'b', label: 'Spectator view', href: 'https://example.com/follow', external: true },
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('link', { name: 'Open Share' }).getAttribute('href')).toBe('/tournament/t1/share');
    const ext = screen.getByRole('link', { name: 'Spectator view' });
    expect(ext.getAttribute('target')).toBe('_blank');
    expect(ext.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('marks danger rows with the danger tone', () => {
    renderMenu([{ key: 'a', label: 'Remove', icon: Trash2, tone: 'danger' }]);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('button', { name: 'Remove' }).className).toContain('text-danger-700');
  });

  it('keyboard: ArrowDown / ArrowUp / Home / End move between rows, Escape closes', () => {
    renderMenu([{ key: 'a', label: 'One' }, { key: 'b', label: 'Two' }, { key: 'c', label: 'Three' }]);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const group = screen.getByRole('group', { name: 'More actions' });
    const one = screen.getByRole('button', { name: 'One' });
    const two = screen.getByRole('button', { name: 'Two' });
    const three = screen.getByRole('button', { name: 'Three' });
    one.focus();
    fireEvent.keyDown(group, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(two);
    fireEvent.keyDown(group, { key: 'End' });
    expect(document.activeElement).toBe(three);
    fireEvent.keyDown(group, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(one);
    fireEvent.keyDown(group, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(three);
    fireEvent.keyDown(group, { key: 'Home' });
    expect(document.activeElement).toBe(one);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('returns focus to the trigger after closing', () => {
    renderMenu([{ key: 'a', label: 'One' }]);
    const trigger = screen.getByRole('button', { name: 'More actions' });
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.activeElement).toBe(trigger);
  });
});
