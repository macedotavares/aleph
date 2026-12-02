#!/usr/bin/env node
// ESLint on some files, as the commit hook and the Claude Code hooks run it
// (docs/quality/gates.md, Lint). The run passes `--pass-on-unpruned-suppressions`:
// the type-aware rules read types across files, so a run over a few files
// reports some rules' counts differently from the full run, and a count under
// the frozen one is no failure here. The full `pnpm lint` stays the authority.
//
//   node scripts/quality/hooks/lint-files.mjs <files...>     (paths from the repo root, or absolute)
import path from 'node:path'
import { findBin, relative, repoRoot, run } from './lib.mjs'
import fs from 'node:fs'

const root = repoRoot()
const files = process.argv
  .slice(2)
  .map((f) => relative(root, f))
  .filter((f) => /^packages\/.*\.(ts|tsx)$/.test(f) && !f.endsWith('.d.ts') && fs.existsSync(path.join(root, f)))

if (files.length === 0) process.exit(0)

// The website's Astro types are generated; the frozen violations were counted with them present.
if (files.some((f) => f.startsWith('packages/site/')) && !fs.existsSync(path.join(root, 'packages/site/.astro/types.d.ts'))) {
  const pnpm = findBin(root, 'pnpm')
  if (pnpm) await run(pnpm, ['--filter', '@aleph/site', 'exec', 'astro', 'sync'], { cwd: root })
}

const eslint = path.join(root, 'node_modules', 'eslint', 'bin', 'eslint.js')
if (!fs.existsSync(eslint)) {
  console.error('lint: eslint is not installed here (run pnpm install). Nothing was checked.')
  process.exit(0)
}
const r = await run(process.execPath, ['--max-old-space-size=8192', eslint, '--pass-on-unpruned-suppressions', '--no-warn-ignored', ...files], { cwd: root })
process.stdout.write(r.stdout)
process.stderr.write(r.stderr)
process.exit(r.status === 0 ? 0 : 1)
