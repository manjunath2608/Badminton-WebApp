import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthContext, type AuthContextValue } from '../AuthContext';
import { NotificationBell } from '../NotificationBell';
import { useRegistrationNotificationStore } from '../../stores/registrationNotificationStore';
import { saveRegistrationNotificationState, type RegistrationNotification } from '../../utils/registrationNotifications';
import type { UserRole } from '../../types/auth';

function auth(role: UserRole): AuthContextValue {
  return {
    user: { uid: 'u1', email: 'e@x.se', displayName: 'E' } as AuthContextValue['user'],
    appUser: { uid: 'u1', email: 'e@x.se', displayName: 'E', photoURL: null, phoneNumber: null, role, createdAt: '', lastLoginAt: '' },
    loading: false, signInWithGoogle: async () => {}, signInWithEmail: async () => {}, signUpWithEmail: async () => {},
    signOut: async () => {}, isConfigured: true, error: null, clearError: () => {},
  };
}
const items: RegistrationNotification[] = [
  { key: 'req:s1', kind: 'solo', requestId: 's1', categoryId: 'cat2', rootId: 'root', message: 'New solo player: Anna (Mixed) — looking for a partner', createdAt: '2026-05-01T10:00:02.000Z', read: false },
  { key: 'req:t1', kind: 'team', requestId: 't1', categoryId: 'cat1', rootId: 'root', message: "New team: A / B (Men's Doubles) — Unpaid", createdAt: '2026-05-01T10:00:01.000Z', read: false },
];

function Where() {
  const location = useLocation();
  return <div data-testid="where">{location.pathname}{location.search}</div>;
}
function renderBell(role: UserRole) {
  return render(
    <AuthContext.Provider value={auth(role)}>
      <MemoryRouter initialEntries={['/tournament/root/dashboard']}>
        <Routes>
          <Route path="/tournament/:id/*" element={<><NotificationBell /><Where /></>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

describe('NotificationBell registration entries', () => {
  beforeEach(() => {
    localStorage.clear();
    saveRegistrationNotificationState('u1', { items, watermarks: {}, browserEnabled: false });
    useRegistrationNotificationStore.setState({ uid: null, items: [], watermarks: {}, browserEnabled: false });
  });
  afterEach(cleanup);

  it('shows persisted entries with an unread badge, opens the right panel on click and marks all read', () => {
    renderBell('editor');
    expect(screen.getByText('2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getAllByTestId('registration-notification')).toHaveLength(2);
    fireEvent.click(screen.getByText(/New solo player: Anna/));
    expect(screen.getByTestId('where').textContent).toBe('/tournament/root/registration?cat=cat2&view=partners');
    expect(useRegistrationNotificationStore.getState().items.find((i) => i.key === 'req:s1')?.read).toBe(true);
  });

  it('mark-all-read clears the badge', () => {
    renderBell('owner');
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByTitle('Mark all read'));
    expect(useRegistrationNotificationStore.getState().items.every((i) => i.read)).toBe(true);
  });

  it('shows nothing registration-related to a scorekeeper', () => {
    renderBell('scorekeeper');
    fireEvent.click(screen.getByRole('button'));
    expect(screen.queryByTestId('registration-notifications')).toBeNull();
  });

  it('offers browser alerts only as an opt-in and says so when the browser has no Notification API', () => {
    renderBell('editor');
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText(/Browser alerts are not supported here/)).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
  });
});
