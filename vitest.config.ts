import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['./test/global-setup.mjs'],
    testTimeout: 60_000,
  },
});
