import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    // A whole app renders in many tests.
    testTimeout: 20_000,
    setupFiles: ['./test/support/setup.ts'],
    // The platform packages: the design system imports its pictures (SVG files), which Vite
    // resolves and Node does not.
    server: { deps: { inline: [/@ismou-workspace\//] } },
  },
});
