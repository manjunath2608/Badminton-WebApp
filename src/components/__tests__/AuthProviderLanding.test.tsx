import { act, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';
import { AuthProvider } from '../AuthProvider';
import { useAuth } from '../AuthContext';

const auth = vi.hoisted(() => ({
  changed: undefined as undefined | ((user: User | null) => Promise<void>),
  get: vi.fn(),
}));
vi.mock('../../lib/firebase', () => ({
  isFirebaseConfigured: () => true, getFirebaseAuth: () => ({}), getFirebaseDatabase: () => ({}),
}));
vi.mock('firebase/auth', async (load) => ({
  ...await load<typeof import('firebase/auth')>(),
  onAuthStateChanged: (_auth: unknown, fn: typeof auth.changed) => { auth.changed = fn; return () => {}; },
}));
vi.mock('firebase/database', () => ({
  ref: vi.fn(), get: auth.get, update: vi.fn(async () => {}), onValue: vi.fn(), off: vi.fn(),
}));
function CurrentRole() {
  const { user, appUser, loading } = useAuth();
  return <span>{loading ? 'loading' : user ? appUser?.role ?? 'no profile' : 'signed out'}</span>;
}
it('waits for the role when an owner signs in after a signed-out visit', async () => {
  render(<AuthProvider><CurrentRole /></AuthProvider>);
  await act(async () => { await auth.changed!(null); });
  expect(screen.getByText('signed out')).toBeDefined();
  let finish!: (result: unknown) => void;
  auth.get.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  let signingIn!: Promise<void>;
  await act(async () => { signingIn = auth.changed!({ uid: 'owner' } as User); });
  expect(screen.getByText('loading')).toBeDefined();
  await act(async () => {
    finish({ exists: () => true, val: () => ({ uid:'owner', role:'admin', isOwner:true }) });
    await signingIn;
  });
  expect(screen.getByText('owner')).toBeDefined();
});
