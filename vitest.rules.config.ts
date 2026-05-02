import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['firebase-rules/**/*.test.{ts,tsx}', 'src/types/__tests__/auth.test.ts'],
  },
});
