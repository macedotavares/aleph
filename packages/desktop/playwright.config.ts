import { defineConfig } from '@playwright/test'

// End-to-end tests drive the PACKAGED app (`pnpm package`) against a
// throwaway workspace. They are deliberately outside `vitest`'s `test`
// script: they need a build, they take seconds rather than milliseconds,
// and per CLAUDE.md tests are an on-demand tool, never a gate.
//
//   pnpm package && pnpm test:e2e
// The multiplayer spike's specs (docs/plans/multiplayer-spike.md) need the Aleph
// Server build, whose window may run WebAssembly: a run against any other build
// leaves them out, so no spec carries a skip.
const SERVER_BUILD_ONLY = ['**/shared-node.spec.ts', '**/shared-node-measure.spec.ts']
const serverBuild = process.env['E2E_APP']?.includes('release-server') === true

export default defineConfig({
  testDir: './e2e',
  testIgnore: serverBuild ? [] : SERVER_BUILD_ONLY,
  // Each test launches its own Electron process against its own user-data
  // dir. Serial keeps the machine sane and the failures readable.
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
})
