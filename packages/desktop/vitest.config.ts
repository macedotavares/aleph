import { realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { defineConfig } from 'vitest/config'
import { searchForWorkspaceRoot } from 'vite'
import react from '@vitejs/plugin-react'
import { emojiDataPlugin } from './scripts/emoji-data.js'

// The folder pdfjs-dist resolves to, whose worker src/lib/pdf.ts loads by its address. In a git worktree given its
// dependencies by worktree-deps.sh it lies in the main checkout, outside the worktree's root, where vite refuses to
// read it; the renderer's project lets vite read it there too (RA6, docs/test-audit.md).
const pdfjsFolder = path.dirname(realpathSync(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')))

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
        // Vite's own default (the workspace's root) and pdfjs's folder: a list given here replaces the default.
        server: { fs: { allow: [searchForWorkspaceRoot(process.cwd()), pdfjsFolder] } },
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
          // The limit GitHub's run gives each test (.github/workflows/unit.yml). Many cases here work for 2 to 4 s
          // alone, and a busy Mac doubles that, past vitest's 5 s (backlog #2467). A limit only ends a test that
          // hangs: how long the app takes is held by the budgets (`pnpm test:budgets`).
          testTimeout: 60_000,
          // `test-support/`: the harnesses' own helpers (`quit-app.ts`).
          // The quality gates' own tests (`scripts/quality`, docs/plans/code-health.md):
          // their seeded fixtures hold violations on purpose and are no tests.
          include: ['electron/**/*.test.ts', 'scripts/**/*.test.ts', 'test-support/**/*.test.ts', '../../scripts/quality/**/*.test.ts'],
          exclude: ['**/node_modules/**', '../../scripts/quality/**/fixtures/**'],
          // A turn of the event loop after each test (macedotavares/aleph-backlog#1268).
          setupFiles: ['./test-support/turn-between-tests.ts', './test-support/no-base-wait.ts'],
        },
      },
    ],
  },
})
