import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { emojiDataPlugin } from './scripts/emoji-data.js'

// Two environments live in this package: the React renderer (jsdom) and the
// Electron main process (node). They need different globals and different
// setup, so they are separate projects rather than one glob.
export default defineConfig({
  test: {
    // Off unless a run passes --coverage (docs/test-audit.md, How it was measured).
    coverage: {
      provider: 'v8',
      reportsDirectory: 'coverage/desktop',
      include: ['electron/**/*.ts', 'src/**/*.{ts,tsx}'],
      reporter: ['json-summary', 'json', 'text-summary'],
    },
    projects: [
      {
        // `virtual:aleph-emoji`, as the build serves it (docs/plans/emoji-panel.md).
        plugins: [react(), emojiDataPlugin()],
        test: {
          name: 'renderer',
          environment: 'jsdom',
          include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
          setupFiles: ['./src/test-setup.ts', './test-support/turn-between-tests.ts'],
        },
      },
      {
        test: {
          name: 'main',
          environment: 'node',
          // `test-support/`: the harnesses' own helpers (`quit-app.ts`).
          // The quality gates' own tests (`scripts/quality`, docs/plans/code-health.md):
          // their seeded fixtures hold violations on purpose and are no tests.
          include: ['electron/**/*.test.ts', 'test-support/**/*.test.ts', '../../scripts/quality/**/*.test.ts'],
          exclude: ['**/node_modules/**', '../../scripts/quality/**/fixtures/**'],
          // A turn of the event loop after each test (macedotavares/aleph-backlog#1268).
          setupFiles: ['./test-support/turn-between-tests.ts'],
        },
      },
    ],
  },
})
