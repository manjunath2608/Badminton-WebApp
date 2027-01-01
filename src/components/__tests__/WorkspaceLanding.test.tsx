import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import App from '../../App';
import { authValueForRole } from '../../test/authHarness';
import { AuthContext, type AuthContextValue } from '../AuthContext';

vi.mock('../../pages/HomePage', () => ({ HomePage: () => <h1>Tournament workspace</h1> }));
vi.mock('../../pages/WeeklyPage', () => ({ WeeklyPage: ({ workspace }: { workspace?: boolean }) => <h1>{workspace ? 'Weekly workspace' : 'Group schedule'}</h1> }));

function landing(path: string, value: AuthContextValue) {
  return <MemoryRouter initialEntries={[path]}><AuthContext.Provider value={value}><App /></AuthContext.Provider></MemoryRouter>;
}

it.each(['admin', 'owner'] as const)('keeps sign-in and tournament screens out of a returning %s launch', async role => {
  const ready = authValueForRole(role);
  const view = render(landing('/login', authValueForRole(null, { loading: true })));
  expect(screen.queryByRole('button', { name: /^Sign in$/ })).toBeNull();
  view.rerender(landing('/login', { ...ready, loading: false, appUser: null }));
  expect(screen.queryByRole('heading', { name: 'Tournament workspace' })).toBeNull();
  view.rerender(landing('/login', ready));
  expect(await screen.findByRole('heading', { name: 'Weekly workspace' })).toBeTruthy();
});

it('opens tournaments for viewers and preserves a shared weekly link for guests', async () => {
  const view = render(landing('/', authValueForRole('viewer')));
  expect(await screen.findByText('Tournament workspace')).toBeTruthy();
  view.unmount();
  render(landing('/weekly', authValueForRole(null)));
  expect(await screen.findByText('Group schedule')).toBeTruthy();
});

it('lands signed-out visitors on the public schedule at the root, managers in the workspace', async () => {
  const view = render(landing('/', authValueForRole(null)));
  expect(await screen.findByText('Group schedule')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Sign in$/ })).toBeNull();
  view.unmount();
  render(landing('/', authValueForRole('owner')));
  expect(await screen.findByText('Weekly workspace')).toBeTruthy();
});
