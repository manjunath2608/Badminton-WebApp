import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { WorkspaceNav } from '../WorkspaceNav';
import { AuthContext } from '../AuthContext';
import { authValueForRole } from '../../test/authHarness';

it('uses the short Tourney / Weekly toggle labels', () => {
  render(
    <MemoryRouter initialEntries={['/weekly/manage']}>
      <AuthContext.Provider value={authValueForRole('owner')}>
        <WorkspaceNav />
      </AuthContext.Provider>
    </MemoryRouter>,
  );
  expect(screen.getByText('Tourney')).toBeTruthy();
  expect(screen.getByText('Weekly')).toBeTruthy();
  expect(screen.queryByText('Tournaments')).toBeNull();
  expect(screen.queryByText('Weekly badminton')).toBeNull();
});
