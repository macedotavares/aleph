#!/usr/bin/env node
// A secrets scan of what is about to be committed (docs/quality/gates.md,
// Secrets). `.gitleaksignore` holds the findings that are known false
// positives. gitleaks is not an npm package: it comes from the machine
// (`brew install gitleaks`) or from the directory QUALITY_TOOLS names. A
// machine without it gets a warning and a pass, so a missing tool never blocks
// a commit it cannot check.
//
//   node scripts/quality/hooks/gitleaks.mjs --staged     the staged changes
//   node scripts/quality/hooks/gitleaks.mjs --working    the staged and the unstaged changes
import { findBin, repoRoot, run } from './lib.mjs'

const root = repoRoot()
const bin = findBin(root, 'gitleaks')
if (bin === null) {
  console.error('gitleaks: not installed (brew install gitleaks). The secrets scan was skipped.')
  process.exit(0)
}
const modes = process.argv.includes('--working') ? [['--staged'], ['--pre-commit']] : [['--staged']]
let failed = false
for (const mode of modes) {
  const r = await run(bin, ['git', ...mode, '--redact', '--no-banner', '--no-color', '--log-level', 'warn'], { cwd: root })
  if (r.status !== 0) {
    failed = true
    process.stderr.write(r.stdout + r.stderr)
  }
}
if (failed)
  console.error(
    'gitleaks: a secret may be in this change. If it is a false positive, its fingerprint goes in .gitleaksignore (the ratchet then asks for a ratchet: commit).',
  )
process.exit(failed ? 1 : 0)
