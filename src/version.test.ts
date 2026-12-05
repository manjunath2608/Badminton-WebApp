import { expect, it } from 'vitest';
import lockfile from '../package-lock.json';
import { APP_VERSION, CHANGELOG } from './version';

it('keeps the displayed version, release notes and npm lockfile in sync', () => {
  expect(CHANGELOG[0].version).toBe(APP_VERSION);
  expect(lockfile.version).toBe(APP_VERSION);
  expect(lockfile.packages[''].version).toBe(APP_VERSION);
});
