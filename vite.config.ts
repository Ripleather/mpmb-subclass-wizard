import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// Relative paths, so the built app works from GitHub Pages' project URL as well as locally.
export default defineConfig({
  base: './',
  plugins: [preact()],
  build: { outDir: 'dist' },
  // Which commit this build is, shown in the app, so a test can be tied to the exact commit.
  define: { __BUILD__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) ?? 'local') },
});
