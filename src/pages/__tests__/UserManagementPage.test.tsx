import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, AuthContextValue } from '../../components/AuthContext';
import { UserManagementPage } from '../UserManagementPage';
import { AppUser } from '../../types/auth';
import { getAllUsers, subscribeToUsers } from '../../stores/authStore';

vi.mock('../../components/AppBackground', () => ({
  AppBackground: () => null,
}));

vi.mock('../../stores/authStore', () => ({
  getAllUsers: vi.fn(),
  subscribeToUsers: vi.fn(),
  updateUserRole: vi.fn(),
}));

vi.mock('../../stores/adminRequestStore', () => ({
  subscribeToPendingRequests: vi.fn(() => vi.fn()),
  approveAdminRequest: vi.fn(),
  denyAdminRequest: vi.fn(),
}));

function makeUser(overrides: Partial<AppUser> = {}): AppUser {
  const now = new Date().toISOString();
  return {
    uid: 'owner',
    email: 'owner@example.com',
    displayName: 'Owner User',
    photoURL: null,
    phoneNumber: null,
    role: 'owner',
    isOwner: true,
    createdAt: now,
    lastLoginAt: now,
    ...overrides,
  };
}

function authValue(appUser: AppUser | null): AuthContextValue {
  return {
    user: appUser ? ({ uid: appUser.uid, email: appUser.email, displayName: appUser.displayName } as AuthContextValue['user']) : null,
    appUser,
    loading: false,
    signInWithGoogle: vi.fn(),
    signInWithEmail: vi.fn(),
    signUpWithEmail: vi.fn(),
    signOut: vi.fn(),
    isConfigured: true,
    error: null,
    clearError: vi.fn(),
  };
}

function renderPage(value: AuthContextValue) {
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter>
        <UserManagementPage />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('UserManagementPage', () => {
  beforeEach(() => {
    vi.mocked(subscribeToUsers).mockReset();
    vi.mocked(getAllUsers).mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('loads users after the current profile becomes owner', async () => {
    const owner = makeUser();
    const viewer = makeUser({
      uid: 'viewer',
      email: 'viewer@example.com',
      displayName: 'Viewer User',
      role: 'viewer',
      isOwner: false,
    });

    vi.mocked(subscribeToUsers).mockImplementation((callback) => {
      callback([owner, viewer]);
      return vi.fn();
    });

    const page = renderPage(authValue(null));
    expect(screen.getByText('Access Denied')).toBeTruthy();

    page.rerender(
      <AuthContext.Provider value={authValue(owner)}>
        <MemoryRouter>
          <UserManagementPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    await screen.findByText('Viewer User');
    expect(screen.getByText('2 registered users · 2 active in the last 30 days')).toBeTruthy();
  });

  it('keeps the current owner visible if the first user-list snapshot is empty', async () => {
    const owner = makeUser();

    vi.mocked(subscribeToUsers).mockImplementation((callback) => {
      callback([]);
      return vi.fn();
    });

    renderPage(authValue(owner));

    await screen.findByText('Owner User');
    await waitFor(() => {
      expect(screen.getByText('1 registered user · 1 active in the last 30 days')).toBeTruthy();
    });
  });

  it('keeps the current owner visible when Firebase denies the full user list', async () => {
    const owner = makeUser();

    vi.mocked(subscribeToUsers).mockImplementation((_callback, onError) => {
      onError?.({ code: 'PERMISSION_DENIED', message: 'Permission denied' });
      return vi.fn();
    });

    renderPage(authValue(owner));

    await screen.findByText('Owner User');
    expect(screen.getByText('Full user list could not be loaded')).toBeTruthy();
    expect(screen.getByText(/owner-compatible admin shape/i)).toBeTruthy();
  });

  it('keeps the current owner visible when a manual refresh is denied', async () => {
    const owner = makeUser();

    vi.mocked(subscribeToUsers).mockImplementation((_callback, onError) => {
      onError?.({ code: 'PERMISSION_DENIED', message: 'Permission denied' });
      return vi.fn();
    });
    vi.mocked(getAllUsers).mockRejectedValue({ code: 'PERMISSION_DENIED', message: 'Permission denied' });

    renderPage(authValue(owner));

    await screen.findByText('Owner User');
    fireEvent.click(screen.getByRole('button', { name: /refresh/i }));

    await screen.findByText('Owner User');
    await waitFor(() => {
      expect(screen.getByText('Full user list could not be loaded')).toBeTruthy();
    });
  });
});
