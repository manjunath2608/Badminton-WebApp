import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '../../components/AuthContext';
import { ProfilePage } from '../ProfilePage';
import type { AppUser } from '../../types/auth';

vi.mock('../../components/AppBackground', () => ({ AppBackground: () => null }));
vi.mock('../../stores/authStore', () => ({ updateUserPhone: vi.fn() }));
vi.mock('../../stores/adminRequestStore', () => ({
  submitAdminRequest: vi.fn(),
  getMyAdminRequest: vi.fn().mockResolvedValue(null),
}));

const now = new Date().toISOString();
const appUser: AppUser = {
  uid: 'u1', email: 'ed@example.com', displayName: 'Ed Editor', photoURL: null, phoneNumber: null, role: 'editor', createdAt: now, lastLoginAt: now,
};
const auth: AuthContextValue = {
  user: { uid: 'u1', email: 'ed@example.com', displayName: 'Ed Editor', providerData: [] } as unknown as AuthContextValue['user'],
  appUser,
  loading: false,
  signInWithGoogle: vi.fn(), signInWithEmail: vi.fn(), signUpWithEmail: vi.fn(), signOut: vi.fn(),
  isConfigured: true, error: null, clearError: vi.fn(),
};

describe('ProfilePage', () => {
  afterEach(cleanup);

  it('has one page title (h2), a 16px phone field and no emoji provider label', () => {
    render(
      <AuthContext.Provider value={auth}>
        <MemoryRouter><ProfilePage /></MemoryRouter>
      </AuthContext.Provider>,
    );
    const titles = screen.getAllByRole('heading', { level: 2 });
    expect(titles).toHaveLength(1);
    expect(titles[0].textContent).toBe('Profile');
    expect(screen.getByRole('button', { name: /back to home/i })).toBeTruthy();
    expect(screen.getByPlaceholderText('+46 70 123 4567').className).toContain('text-base');
    expect(screen.getByText('Email and password')).toBeTruthy();
    expect(screen.getByRole('button', { name: /request admin access/i })).toBeTruthy();
  });
});
