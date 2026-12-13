#!/usr/bin/env -S npx tsx
// What a session reads at its start (docs/plans/lighter-process.md, items 6 and 11): CLAUDE.md
// at 200 lines or fewer, and CLAUDE.md with what the SessionStart hooks print at 12,000 tokens
// or fewer (start-budget-lib.ts).
//
//   pnpm check:start   runs the SessionStart hooks as a session's start does, prints the count
//                      and each part's share, and exits 1 past either budget
//
// The line budget is held by start-budget.test.ts too. Exit 0: within both. Exit 1: past one.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { repoRoot } from './files'
import { lines, MAX_TOKENS, startFindings, startTokens, tokens } from './start-budget-lib'

interface Settings {
  hooks?: Record<string, Array<{ hooks: Array<{ command: string }> }>>
}

/** The text a hook's output puts in a session: its additionalContext, or the plain output. */
function contextOf(out: string): string {
  if (out === '') return ''
  try {
    return (JSON.parse(out) as { hookSpecificOutput?: { additionalContext?: string } }).hookSpecificOutput?.additionalContext ?? ''
  } catch {
    // why: a hook's plain output reaches the session as it is
    return out
  }
}

/** What each SessionStart hook in .claude/settings.json puts in a session, by its script's name. */
function startHooks(root: string): Record<string, string> {
  const settings = JSON.parse(fs.readFileSync(path.join(root, '.claude/settings.json'), 'utf8')) as Settings
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'aleph-start-budget-'))
  const input = JSON.stringify({ hook_event_name: 'SessionStart', source: 'startup', session_id: 'start-budget', cwd: root })
  const printed: Record<string, string> = {}
  for (const group of settings.hooks?.SessionStart ?? []) {
    for (const h of group.hooks) {
      const script = /\.claude\/hooks\/[\w-]+\.mjs/.exec(h.command)?.[0]
      if (script === undefined) continue
      const r = spawnSync(process.execPath, [path.join(root, script)], {
        cwd: root,
        input,
        encoding: 'utf8',
        timeout: 30_000,
        env: { ...process.env, CLAUDE_PROJECT_DIR: root, ALEPH_BOARD_STATE_DIR: state },
      })
      printed[path.basename(script)] = contextOf(r.stdout.trim())
    }
  }
  fs.rmSync(state, { recursive: true, force: true })
  return printed
}

const root = repoRoot()
const claudeMd = fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8')
const printed = startHooks(root)
const parts = [`CLAUDE.md ${tokens(claudeMd)} (${lines(claudeMd)} lines)`, ...Object.entries(printed).map(([name, t]) => `${name} ${tokens(t)}`)]
console.log(`start: about ${startTokens(claudeMd, printed)} tokens of ${MAX_TOKENS}: ${parts.join(', ')}`)
const findings = startFindings(claudeMd, printed)
for (const f of findings) console.log(`- ${f}`)
process.exitCode = findings.length === 0 ? 0 : 1
