import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Off unless a run passes --coverage (docs/test-audit.md, How it was measured).
    coverage: { provider: 'v8', reportsDirectory: 'coverage/shared', include: ['src/**/*.ts'], reporter: ['json-summary', 'json', 'text-summary'] },
  },
})
