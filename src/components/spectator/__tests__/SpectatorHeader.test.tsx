import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpectatorHeader } from '../SpectatorHeader';

function renderHeader(overrides: Partial<React.ComponentProps<typeof SpectatorHeader>> = {}) {
  const props: React.ComponentProps<typeof SpectatorHeader> = {
    title: 'Spring Cup',
    venue: 'Main Hall',
    dateLabel: 'May 2, 2026',
    statusLabel: 'Group stage',
    logoSrc: 'logo.png',
    clubName: 'Shuttle Smashers Club',
    syncStatus: 'synced',
    updatedAt: '10:42',
    onShare: vi.fn(),
    alertsOpen: false,
    onToggleAlerts: vi.fn(),
    onRefresh: vi.fn(),
    refreshing: false,
    ...overrides,
  };
  render(<SpectatorHeader {...props} />);
  return props;
}

describe('SpectatorHeader', () => {
  afterEach(() => cleanup());

  it('shows a compact, clamped title and a single row of meta chips', () => {
    renderHeader({ title: 'A very long tournament title '.repeat(8) });
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.className).toContain('line-clamp-2');
    expect(h1.className).toContain("text-2xl");
    expect(h1.className).not.toMatch(/text-(4xl|5xl)/);
    expect(screen.getByText('Main Hall')).toBeTruthy();
    expect(screen.getByText('May 2, 2026')).toBeTruthy();
    expect(screen.getByText('Group stage')).toBeTruthy();
  });

  it('shows the live indicator and wires Share, Alerts and Refresh', () => {
    const props = renderHeader();
    expect(screen.getByRole('status').textContent).toContain('Live');
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    fireEvent.click(screen.getByRole('button', { name: 'Alerts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(props.onShare).toHaveBeenCalled();
    expect(props.onToggleAlerts).toHaveBeenCalled();
    expect(props.onRefresh).toHaveBeenCalled();
  });

  it('shows the Organizer view link only when an href is given', () => {
    renderHeader();
    expect(screen.queryByRole('link', { name: 'Organizer view' })).toBeNull();
    cleanup();
    renderHeader({ organizerHref: '#/tournament/t1/dashboard' });
    expect(screen.getByRole('link', { name: 'Organizer view' }).getAttribute('href')).toBe('#/tournament/t1/dashboard');
  });

  it('reports offline state', () => {
    renderHeader({ syncStatus: 'offline' });
    expect(screen.getByRole('status').textContent).toContain('Offline');
  });
});
