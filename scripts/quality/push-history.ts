#!/usr/bin/env -S npx tsx
// Refuses a push that carries the history from before 2026-12-18 (push-history-lib.ts says why).
//
//   pnpm check:push-history <remote> <url> < refs   what git hands a pre-push hook
//   pnpm check:push-history                         the branch checked out, before a push by hand
//
// Exit 0: every ref starts at a clean first commit. Exit 1: one doesn't.
import fs from 'node:fs'
import { git, repoRoot } from './files'
import { isArchive, parsePushed, pushFindings } from './push-history-lib'

const root = repoRoot()
const url = process.argv[3]
const refs =
  url === undefined ? [{ local: 'HEAD', sha: git(root, ['rev-parse', 'HEAD']).trim(), remote: 'any branch' }] : parsePushed(fs.readFileSync(0, 'utf8'))
const findings = url !== undefined && isArchive(url) ? [] : pushFindings(root, refs)
for (const f of findings) console.error(`push-history: ${f}`)
if (findings.length > 0)
  console.error(
    'push-history: this repository is public, and its history was cleaned on 2026-12-18. Nothing from before may be pushed to it. ' +
      'Rebuild the branch on origin/main and bring over your own changes alone (macedotavares/aleph-backlog#1689).',
  )
process.exitCode = findings.length === 0 ? 0 : 1
