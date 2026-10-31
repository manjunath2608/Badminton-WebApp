import { afterEach, describe, expect, it } from 'vitest';
import { FRESH_PAGE_WINDOW_MS, isUserWorking, shouldReloadForUpdate } from '../swUpdate';

const base = { openedAt: 1_000, now: 1_000 + 5_000, interacted: false, working: false };

describe('shouldReloadForUpdate', () => {
  it('reloads an untouched page that was only just opened', () => {
    expect(shouldReloadForUpdate(base)).toBe(true);
  });

  it('never reloads once the person has tapped or typed, even within the first minute', () => {
    expect(shouldReloadForUpdate({ ...base, interacted: true })).toBe(false);
  });

  it('never reloads under an open dialog or a focused field', () => {
    expect(shouldReloadForUpdate({ ...base, working: true })).toBe(false);
  });

  it('leaves older pages alone', () => {
    expect(shouldReloadForUpdate({ ...base, now: base.openedAt + FRESH_PAGE_WINDOW_MS + 1 })).toBe(false);
  });
});

describe('isUserWorking', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('is false on a plain page and true with a dialog open or a field focused', () => {
    expect(isUserWorking()).toBe(false);
    document.body.innerHTML = '<div role="dialog"></div>';
    expect(isUserWorking()).toBe(true);
    document.body.innerHTML = '<input id="score" />';
    (document.getElementById('score') as HTMLInputElement).focus();
    expect(isUserWorking()).toBe(true);
  });
});
