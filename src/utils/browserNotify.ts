/**
 * Browser (OS-level) notifications and a short chime for new registrations.
 * Everything is optional and fails soft: iOS Safari outside an installed PWA has no
 * Notification API, and audio can be blocked until the user has interacted with the page.
 */

export type BrowserNotificationSupport = 'unsupported' | 'default' | 'granted' | 'denied';

export function browserNotificationSupport(): BrowserNotificationSupport {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  } catch {
    return 'unsupported';
  }
}

/** Ask for permission. Call ONLY from a click handler. Returns the resulting state. */
export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationSupport> {
  if (browserNotificationSupport() === 'unsupported') return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return browserNotificationSupport();
  }
}

export function showBrowserNotification(title: string, body: string, tag: string): boolean {
  if (browserNotificationSupport() !== 'granted') return false;
  try {
    new Notification(title, { body, tag, icon: './shuttle-smashers-logo.jpg' });
    return true;
  } catch {
    return false;
  }
}

export function playRegistrationChime(): void {
  try {
    const AudioCtor = window.AudioContext
      || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    const gain = ctx.createGain();
    gain.gain.value = 0.08;
    gain.connect(ctx.destination);
    [660, 880].forEach((frequency, index) => {
      const osc = ctx.createOscillator();
      osc.frequency.value = frequency;
      osc.connect(gain);
      osc.start(ctx.currentTime + index * 0.14);
      osc.stop(ctx.currentTime + index * 0.14 + 0.12);
    });
    setTimeout(() => { void ctx.close(); }, 500);
  } catch {
    // Audio not available.
  }
}
