#!/usr/bin/env node
// In the cloud only (CLAUDE_CODE_REMOTE): tells a session to commit and push
// once its checkout has held work GitHub doesn't have (files changed or new,
// or commits on no remote) for 20 minutes. A cloud container can stop in the
// middle of a turn, at a usage limit or an idle stop, and the work in it goes
// with it; the Stop gate runs only at a turn's end. #70's fix was lost this
// way on 2026-12-11 (docs/plans/lighter-process.md, item 3).
//
// PostToolUse, on every tool. It looks at most once a minute, on a `claude/`
// branch only, and says it at most once every 20 minutes while the work stays
// unpushed. Silent on any error: a hook that fails never gets in a session's
// way. Its state is <state dir>/aleph-wip-<key>.json, per session and checkout.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { findRoot, readInput, sessionKey, stateDir } from './io.mjs'

const LOOK_MS = 60_000
const WAIT_MS = 20 * 60_000

const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).trim()

/** What the checkout holds that no remote does: files changed or new, and commits on no remote branch. */
function unpushed(root) {
  const files = git(root, ['status', '--porcelain'])
    .split('\n')
    .filter((l) => l !== '').length
  const commits = Number(git(root, ['rev-list', '--count', 'HEAD', '--not', '--remotes']))
  return { files, commits }
}

function readState(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    // why: no state yet is this session's first look
    return {}
  }
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

async function main() {
  if (process.env.CLAUDE_CODE_REMOTE !== 'true') return
  const input = await readInput()
  if (input === null) return
  const root = findRoot(typeof input.cwd === 'string' ? input.cwd : process.cwd())
  if (root === null) return
  const file = path.join(stateDir(), `aleph-wip-${sessionKey(input.session_id, root)}.json`)
  const now = Date.now()
  const state = readState(file)
  if (state.looked !== undefined && now - state.looked < LOOK_MS) return

  const branch = git(root, ['branch', '--show-current'])
  const { files, commits } = branch.startsWith('claude/') ? unpushed(root) : { files: 0, commits: 0 }
  const next = files === 0 && commits === 0 ? { looked: now } : { looked: now, since: state.since ?? now, told: state.told }
  if (next.since !== undefined && now - next.since >= WAIT_MS && (next.told === undefined || now - next.told >= WAIT_MS)) {
    next.told = now
    const what = [files > 0 ? plural(files, 'changed file') : '', commits > 0 ? plural(commits, 'commit') + ' on no remote' : '']
      .filter((s) => s !== '')
      .join(' and ')
    const minutes = Math.round((now - next.since) / 60_000)
    const text = `Commit and push your work in progress now. The checkout ${root}, on ${branch}, has held ${what} for ${minutes} minutes that GitHub doesn't have, and a cloud container can stop in the middle of a turn, taking it with it (#70's fix was lost this way). Commit what passes the hooks and push the branch; what can't be committed yet goes in a hand-off note on the board, naming the files.`
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: text } }))
  }
  fs.mkdirSync(stateDir(), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(next))
}

main().catch(() => {
  // why: a reminder that fails stays silent; the session goes on
})
