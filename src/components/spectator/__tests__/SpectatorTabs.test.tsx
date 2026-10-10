import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SpectatorTabs, type SpectatorTabItem } from '../SpectatorTabs';
import { useRememberedTab } from '../../../hooks/useStoredTab';

const KEY = 'spectator-tab:test';

function Harness({ tabs }: { tabs: SpectatorTabItem[] }) {
  const [active, select] = useRememberedTab(KEY, tabs.map((t) => t.key), 'live');
  return (
    <>
      <SpectatorTabs tabs={tabs} active={active} onChange={select} />
      <p data-testid="active">{active}</p>
    </>
  );
}

const live: SpectatorTabItem = { key: 'live', label: 'Live', count: 2, live: true };
const schedule: SpectatorTabItem = { key: 'schedule', label: 'Schedule', count: 5 };
const bracket: SpectatorTabItem = { key: 'bracket', label: 'Bracket' };

describe('SpectatorTabs', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    window.sessionStorage.clear();
  });
  afterEach(() => cleanup());

  it('renders exactly the tabs it is given, with counts only when positive', () => {
    render(<Harness tabs={[live, schedule, bracket, { key: 'results', label: 'Results', count: 0 }]} />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Live2', 'Schedule5', 'Bracket', 'Results']);
    expect(screen.getByRole('tab', { name: /Live/ }).getAttribute('aria-selected')).toBe('true');
  });

  it('renders nothing without tabs', () => {
    const { container } = render(<SpectatorTabs tabs={[]} active="live" onChange={() => undefined} />);
    expect(container.firstChild).toBeNull();
  });

  it('remembers the selection in sessionStorage and restores it', () => {
    const tabs = [live, schedule, bracket];
    const first = render(<Harness tabs={tabs} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Bracket' }));
    expect(screen.getByTestId('active').textContent).toBe('bracket');
    expect(window.sessionStorage.getItem(KEY)).toBe('bracket');
    first.unmount();
    render(<Harness tabs={tabs} />);
    expect(screen.getByTestId('active').textContent).toBe('bracket');
    expect(screen.getByRole('tab', { name: 'Bracket' }).getAttribute('aria-selected')).toBe('true');
  });

  it('falls back to Live when the remembered tab no longer has content', () => {
    window.sessionStorage.setItem(KEY, 'bracket');
    render(<Harness tabs={[live, schedule]} />);
    expect(screen.getByTestId('active').textContent).toBe('live');
  });

  it('still works when sessionStorage throws', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    render(<Harness tabs={[live, schedule]} />);
    fireEvent.click(screen.getByRole('tab', { name: /Schedule/ }));
    expect(screen.getByTestId('active').textContent).toBe('schedule');
    getItem.mockRestore();
    setItem.mockRestore();
  });

  it('moves selection with the arrow keys', () => {
    render(<Harness tabs={[live, schedule, bracket]} />);
    fireEvent.keyDown(screen.getByRole('tab', { name: /Live/ }), { key: 'ArrowRight' });
    expect(screen.getByTestId('active').textContent).toBe('schedule');
    fireEvent.keyDown(screen.getByRole('tab', { name: /Schedule/ }), { key: 'End' });
    expect(screen.getByTestId('active').textContent).toBe('bracket');
  });
});
