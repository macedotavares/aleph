import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from '@playwright/test'

// The efficiency audit's probe (docs/plans/efficiency-audit.md): one run
// measures every gesture on one workspace, in order, against the PACKAGED
// app. On demand, kept apart from the e2e suite.
//
//   pnpm package && AUDIT_LABEL=6k pnpm efficiency
//   AUDIT_WORKSPACE=<folder> AUDIT_LABEL=25k pnpm efficiency
//
// `AUDIT_SPEC` names another probe kept in this folder, run alone:
// `AUDIT_SPEC=rename.spec.ts` for a rename and its catch-up (EA15b part 2d).
//
// A run's limit is `AUDIT_HOURS`, 4 by default: a million blocks, with the
// semantic index's first build, takes longer (EA15).
export default defineConfig({
  testDir: '.',
  testMatch: process.env['AUDIT_SPEC'] ?? 'gestures.spec.ts',
  workers: 1,
  fullyParallel: false,
  timeout: Number(process.env['AUDIT_HOURS'] ?? 4) * 60 * 60_000,
  reporter: [['list']],
  outputDir: join(tmpdir(), 'aleph-audit-output'),
})
