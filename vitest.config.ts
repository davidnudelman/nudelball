import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    environment: 'node',
    globals: true,
    /* Load real stylesheets, so tests can check that classes exist. */
    css: true,
    include: ['tests/**/*.test.ts'],
  },
});
