#!/usr/bin/env node
// The dead-code gate at the commit hook (docs/quality/gates.md, Dead code;
// backlog #1258). `knip.json` gives a kind that still has findings the
// severity `warn`, so knip's own exit code passes a count that rose. This
// hook makes the comparison `scripts/quality/knip-gate.test.ts` makes: knip's
// live count of each kind against the count in docs/quality/baseline.json.
// Any kind above its baseline fails the commit, whatever its severity.
import fs from 'node:fs'
import path from 'node:path'
import { findBin, repoRoot, run } from './lib.mjs'

const root = repoRoot()
const bin = findBin(root, 'knip')
if (bin === null) {
  console.error('knip: not installed (pnpm install). The dead-code check was skipped.')
  process.exit(0)
}
const baseline = JSON.parse(fs.readFileSync(path.join(root, 'docs/quality/baseline.json'), 'utf8'))
const counts = baseline.measures['06-dead-code'].counts

const r = await run(bin, ['--reporter', 'json', '--no-progress', '--no-exit-code'], { cwd: root })
const start = r.stdout.indexOf('{"issues"')
if (start < 0) {
  process.stderr.write(`knip printed no report: ${(r.stderr || r.stdout).slice(0, 500)}\n`)
  process.exit(1)
}
const report = JSON.parse(r.stdout.slice(start))
const found = {}
for (const issue of report.issues) for (const [kind, list] of Object.entries(issue)) if (Array.isArray(list)) found[kind] = (found[kind] ?? 0) + list.length

const over = Object.entries(found)
  .filter(([kind, n]) => n > (counts[kind] ?? 0))
  .map(([kind, n]) => `  ${kind}: ${n} found, ${counts[kind] ?? 0} in docs/quality/baseline.json`)
if (over.length > 0) {
  console.error(
    `knip: more dead code than the baseline holds.\n${over.join('\n')}\nRun \`pnpm knip\` to see it. Remove it; a kind's baseline does not rise without a ratchet: commit.`,
  )
  process.exit(1)
}
