import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthContext, type AuthContextValue } from '../AuthContext';
import { AccountMenu } from '../AccountMenu';
import { HomeHeader } from '../HomeHeader';
import type { UserRole } from '../../types/auth';

afterEach(() => cleanup());

function auth(role: UserRole): AuthContextValue {
  return {
    user: { uid: 'u1', email: 'e@x.se', displayName: 'Eva Example' } as AuthContextValue['user'],
    appUser: { uid: 'u1', email: 'e@x.se', displayName: 'Eva Example', photoURL: null, phoneNumber: null, role, createdAt: '', lastLoginAt: '' },
    loading: false, signInWithGoogle: async () => {}, signInWithEmail: async () => {}, signUpWithEmail: async () => {},
    signOut: async () => {}, isConfigured: true, error: null, clearError: () => {},
  };
}

function Where() {
  const location = useLocation();
  return <div data-testid="where">{location.pathname}</div>;
}

function renderMenu(role: UserRole, onSignOut = vi.fn()) {
  render(
    <AuthContext.Provider value={auth(role)}>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="*" element={<><AccountMenu onSignOut={onSignOut} /><Where /></>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
  const trigger = screen.getByRole('button', { name: 'More' });
  trigger.focus(); // browsers focus a button on click; fireEvent.click alone does not
  fireEvent.click(trigger);
  return { onSignOut, dialog: screen.getByRole('dialog', { name: 'Account' }) };
}

describe('AccountMenu', () => {
  it('lists Profile, History, Users and Sign out for the owner', () => {
    const { dialog } = renderMenu('owner');
    for (const name of ['Profile', 'History', 'Users', 'Sign out']) {
      expect(within(dialog).getByRole('button', { name })).toBeTruthy();
    }
    expect(within(dialog).getByText('Eva Example')).toBeTruthy();
  });

  it.each(['admin', 'editor', 'scorekeeper', 'viewer'] as UserRole[])('hides Users and History for %s but keeps Profile and Sign out', (role) => {
    const { dialog } = renderMenu(role);
    expect(within(dialog).queryByRole('button', { name: 'Users' })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'History' })).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Profile' })).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });

  it('navigates and closes the sheet when a destination is chosen', () => {
    renderMenu('owner');
    fireEvent.click(screen.getByRole('button', { name: 'Users' }));
    expect(screen.getByTestId('where').textContent).toBe('/users');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('signs out through the callback and closes the sheet', () => {
    const { onSignOut } = renderMenu('editor');
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('gives every row the same 48px minimum height and styles Sign out as destructive', () => {
    const { dialog } = renderMenu('owner');
    const rows = ['Profile', 'History', 'Users', 'Sign out'].map((name) => within(dialog).getByRole('button', { name }));
    for (const row of rows) expect(row.className).toContain('min-h-12');
    expect(rows[3].className).toContain('text-danger-700');
    expect(rows[0].className).not.toContain('text-danger-700');
  });

  it('moves focus into the sheet, traps Tab / Shift+Tab, closes on Escape and restores focus to the trigger', () => {
    renderMenu('owner');
    const dialog = screen.getByRole('dialog', { name: 'Account' });
    const close = within(dialog).getByRole('button', { name: 'Close dialog' });
    const signOut = within(dialog).getByRole('button', { name: 'Sign out' });
    expect(document.activeElement).toBe(close);

    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(signOut);
    fireEvent.keyDown(signOut, { key: 'Tab' });
    expect(document.activeElement).toBe(close);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'More' }));
  });
});

describe('HomeHeader', () => {
  function renderHeader(role: UserRole) {
    return render(
      <AuthContext.Provider value={auth(role)}>
        <MemoryRouter>
          <HomeHeader onSignOut={() => {}} maxWidthClass="max-w-5xl" />
        </MemoryRouter>
      </AuthContext.Provider>,
    );
  }

  it('is one solid row of equal 44px icon buttons', () => {
    renderHeader('owner');
    const header = screen.getByRole('banner');
    expect(header.className).toContain('bg-white');
    expect(header.className).not.toMatch(/backdrop-blur|bg-white\//);
    expect(header.className).toContain('safe-area-pt');
    const icons = ['Notifications', 'Tournament history', 'Profile', 'More'].map((name) => within(header).getByRole('button', { name: new RegExp(`^${name}`) }));
    for (const icon of icons) {
      expect(icon.className).toContain('h-11');
      expect(icon.className).toContain('w-11');
    }
    expect(header.innerHTML).not.toMatch(/flex-wrap/);
  });

  it('only offers the History shortcut to roles that may manage users', () => {
    renderHeader('editor');
    expect(screen.queryByRole('button', { name: 'Tournament history' })).toBeNull();
    expect(screen.getByRole('button', { name: 'More' })).toBeTruthy();
  });
});
