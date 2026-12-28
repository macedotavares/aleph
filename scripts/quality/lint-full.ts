#!/usr/bin/env -S npx tsx
// The full lint, as the nightly run on GitHub runs it (backlog #2138;
// docs/quality/gates.md, Lint). The commit hook and the Stop gate lint only the
// changed files and let a frozen count that went too high pass, so this run is
// the one that finds it. It lints every package once with `--prune-suppressions`
// into a copy of the frozen list, then names each count the copy lowered and
// each violation over a count. The frozen list itself is never written.
//
//   pnpm lint:full                       the frozen list at the root
//   pnpm lint:full --suppressions <file> another list, to see what it would find
//
// On GitHub each finding is an annotation, and the step's summary lists them all.
// Exit 0: clean. Exit 1: findings. Exit 2: it could not run.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { repoRoot } from './files'
import { annotation, findings, staleCounts, violations, type EslintResult, type Suppressions } from './lint-full-lib'

const LIST = 'eslint-suppressions.json'

function main(): number {
  const root = repoRoot()
  const args = process.argv.slice(2)
  const at = args.indexOf('--suppressions')
  const listPath = at >= 0 ? (args[at + 1] ?? LIST) : LIST
  const listText = fs.readFileSync(path.resolve(root, listPath), 'utf8')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aleph-lint-full-'))
  try {
    const copy = path.join(dir, LIST)
    const report = path.join(dir, 'report.json')
    fs.writeFileSync(copy, listText)
    const eslint = path.join(root, 'node_modules', 'eslint', 'bin', 'eslint.js')
    const r = spawnSync(
      process.execPath,
      ['--max-old-space-size=8192', eslint, '--suppressions-location', copy, '--prune-suppressions', '--format', 'json', '--output-file', report, 'packages'],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'inherit', 'inherit'] },
    )
    if ((r.status !== 0 && r.status !== 1) || !fs.existsSync(report)) {
      console.error(`lint:full: ESLint could not run (exit ${String(r.status ?? r.signal)}). Nothing was checked.`)
      return 2
    }
    const stale = staleCounts(JSON.parse(listText) as Suppressions, JSON.parse(fs.readFileSync(copy, 'utf8')) as Suppressions)
    const found = violations(JSON.parse(fs.readFileSync(report, 'utf8')) as EslintResult[], root)
    const all = findings(stale, found, listText, LIST)
    const onGitHub = process.env.GITHUB_ACTIONS === 'true'
    for (const f of all) console.log(onGitHub ? annotation(f) : `${f.path}:${f.line} ${f.message}`)
    const head =
      all.length === 0
        ? 'lint:full: every frozen count matches the tree, and no violation passes one.'
        : `lint:full: ${stale.length} frozen ${stale.length === 1 ? 'count' : 'counts'} went stale, and ${found.length} ${found.length === 1 ? 'violation passes' : 'violations pass'} a frozen count.`
    console.log(head)
    const summary = process.env.GITHUB_STEP_SUMMARY
    if (summary !== undefined) fs.appendFileSync(summary, [head, ...all.map((f) => `- \`${f.path}:${f.line}\` ${f.message}`)].join('\n') + '\n')
    return all.length === 0 ? 0 : 1
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

process.exit(main())
