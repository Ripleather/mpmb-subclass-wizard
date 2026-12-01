import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// Relative paths, so the built app works from GitHub Pages' project URL as well as locally.
export default defineConfig({
  base: './',
  plugins: [preact()],
  build: { outDir: 'dist' },
});
