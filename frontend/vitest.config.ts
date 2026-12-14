// SPDX-License-Identifier: AGPL-3.0-or-later
// Unit tests (Vitest + Testing Library). Kept apart from vite.config.ts so the
// PWA / Tailwind build plugins don't run under test.
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
});
