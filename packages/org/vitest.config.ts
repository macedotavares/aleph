import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    // As the desktop package's main process: the corpus's cases pass vitest's 5 s on a busy Mac (backlog #2467).
    testTimeout: 60_000,
    include: ['src/**/*.test.ts'],
    // Off unless a run passes --coverage (docs/test-audit.md, How it was measured).
    coverage: { provider: 'v8', reportsDirectory: 'coverage/org', include: ['src/**/*.ts'], reporter: ['json-summary', 'json', 'text-summary'] },
  },
})
