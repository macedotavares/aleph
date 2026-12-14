#!/usr/bin/env node
// SessionStart hook (docs/quality/gates.md, Finding what exists): puts the ratchet's
// scoreboard in front of the session, as the stale-branches hook puts the branches.
// Not a gate. Silent on any failure: a worktree with no node_modules, no ratchet
// files, a run past 8 s.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { findRoot, readInput } from './io.mjs'

// CLAUDE.md's share of the start budget (docs/quality/gates.md, The start budget). The whole
// count runs every start hook, this one included, so it stays in `pnpm check:start`.
function startLine(root) {
  try {
    const text = fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8')
    const n = text.replace(/\n$/, '').split('\n').length
    return `\nThe start budget: CLAUDE.md is ${n} of 200 lines, about ${Math.ceil(text.length / 4)} tokens; the whole start is held to 12,000 tokens (pnpm check:start).`
  } catch {
    return ''
  }
}

try {
  const input = await readInput()
  if (input === null || input.hook_event_name !== 'SessionStart') process.exit(0)
  const root = findRoot(typeof input.cwd === 'string' ? input.cwd : process.cwd())
  if (root === null) process.exit(0)
  const tsx = path.join(root, 'node_modules', '.bin', 'tsx')
  if (!fs.existsSync(tsx) || !fs.existsSync(path.join(root, 'docs/quality/ratchet.json'))) process.exit(0)
  const table = execFileSync(tsx, ['scripts/quality/ratchet.ts', '--scoreboard'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 8000,
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trimEnd()
  if (table === '') process.exit(0)
  const text =
    'The ratchet scoreboard (pnpm check:ratchet --scoreboard; docs/quality/gates.md, The ratchet). No number a gate holds may rise. A commit that raises one starts with "ratchet:", which is the user\'s call. A number that fell is locked with pnpm check:ratchet:tighten.\n' +
    `${table}\n` +
    "Before writing a helper, run pnpm find-similar <words>, and read the area in docs/repo-map.md and the folder's README.md." +
    startLine(root)
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } }))
} catch {
  // why: a hook that fails never gets in a session's way
}
process.exit(0)
