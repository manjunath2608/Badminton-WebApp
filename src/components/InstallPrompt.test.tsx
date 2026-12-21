import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INSTALL_DISMISSED_KEY, InstallPrompt } from './InstallPrompt';

function fireInstallPrompt() {
  const prompt = vi.fn(async () => undefined);
  const event = new Event('beforeinstallprompt') as Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' }>;
  };
  event.prompt = prompt;
  event.userChoice = Promise.resolve({ outcome: 'accepted' as const });
  act(() => window.dispatchEvent(event));
  return prompt;
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('InstallPrompt', () => {
  it('stays hidden until the browser offers installation', () => {
    render(<InstallPrompt />);
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
  });

  it('shows on beforeinstallprompt and installs on tap', async () => {
    render(<InstallPrompt />);
    const prompt = fireInstallPrompt();
    const button = await screen.findByRole('button', { name: 'Install' });
    fireEvent.click(button);
    expect(prompt).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
  });

  it('remembers dismissal and does not show again', async () => {
    const { unmount } = render(<InstallPrompt />);
    fireInstallPrompt();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Dismiss install prompt' }),
    );
    expect(localStorage.getItem(INSTALL_DISMISSED_KEY)).toBe('1');
    unmount();
    render(<InstallPrompt />);
    fireInstallPrompt();
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
  });
});
