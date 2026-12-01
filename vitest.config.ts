import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

export default defineConfig({
  plugins: [preact()],
  test: {
    globalSetup: ['./test/global-setup.mjs'],
    testTimeout: 60_000,
  },
});
