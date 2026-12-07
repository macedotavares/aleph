#!/usr/bin/env node
// PostToolUse hook, after an Edit or a Write (docs/quality/gates.md, The Claude
// Code hooks): runs ESLint and the Prettier check on the file that was just
// written and, when it is over its size ceiling, says so. What remains is the
// message the session reads (exit 2: Claude Code shows stderr to the model
// after the tool has run). Nothing is rewritten here: a hook that changes the
// file under the session makes its next edit fail. A clean file prints nothing.
// Every edited path joins this session's list for the Stop gate. Only TypeScript under packages/ is read; frozen violations (the suppressions) stay silent.
//
// Contract: input on stdin as JSON (`tool_input.file_path`, `cwd`); exit 0 with
// no output for a clean file, exit 2 with the findings on stderr, any other
// exit for a failure of the hook itself (a notice to the person, the work goes on).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findRoot, readInput, recordEdit } from './io.mjs'
import { run } from '../../scripts/quality/hooks/lib.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
/** What the whole hook may take. A run past it is cut off and reported, and the work goes on. */
const BUDGET_MS = Number(process.env.ALEPH_POST_EDIT_BUDGET_MS ?? 45_000)

try {
  const input = await readInput()
  const file = input?.tool_input?.file_path
  if (typeof file !== 'string') process.exit(0)
  const root = findRoot(file)
  if (root === null) process.exit(0)
  const rel = path.relative(root, path.resolve(file)).split(path.sep).join('/')
  // The Stop gate checks the files of this list only, so another session's uncommitted work does not fail this one.
  // A sub-agent's edits carry `agent_id`: its own commit hook answers for them, so they stay out of this session's list and its Stop is not held by work in flight.
  if (!rel.startsWith('../') && typeof input?.agent_id !== 'string') recordEdit(input?.session_id, root, rel)
  if (!/^packages\/.*\.(ts|tsx)$/.test(rel) || rel.endsWith('.d.ts') || !fs.existsSync(path.join(root, rel))) process.exit(0)

  // The scripts come from the checkout the file is in when it has them, and from this one otherwise.
  const scripts = fs.existsSync(path.join(root, 'scripts/quality/hooks'))
    ? path.join(root, 'scripts/quality/hooks')
    : path.resolve(HERE, '../../scripts/quality/hooks')
  const [lint, format] = await Promise.all([
    run(process.execPath, [path.join(scripts, 'lint-files.mjs'), rel], { cwd: root, timeoutMs: BUDGET_MS }),
    run(process.execPath, [path.join(scripts, 'format-check.mjs'), rel], { cwd: root, timeoutMs: BUDGET_MS }),
  ])
  if (lint.timedOut || format.timedOut) {
    console.error(`post-edit: the checks of ${rel} took longer than ${BUDGET_MS / 1000} s and were cut off. Run pnpm lint when you are done.`)
    process.exit(1)
  }
  const problems = []
  if (lint.status !== 0) problems.push(`ESLint (what remains after the frozen violations):\n${(lint.stdout + lint.stderr).trim()}`)
  if (format.status !== 0) problems.push((format.stdout + format.stderr).trim())
  const ceilings = path.join(root, 'docs/quality/file-size-ceilings.json')
  if (fs.existsSync(ceilings)) {
    const c = JSON.parse(fs.readFileSync(ceilings, 'utf8'))
    const text = fs.readFileSync(path.join(root, rel), 'utf8')
    const lines = text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0)
    const max = c.files?.[rel] ?? c.limit
    if (lines > max)
      problems.push(
        `size: ${rel} has ${lines} lines, over its ceiling of ${max}${c.files?.[rel] === undefined ? ` (the limit for a file with no ceiling is ${c.limit})` : ''}. A file over a ceiling may only shrink: split it, or move code out of it.`,
      )
  }
  if (problems.length === 0) process.exit(0)
  console.error(`The file you just wrote has findings (${rel}):\n\n${problems.join('\n\n')}`)
  process.exit(2)
} catch (e) {
  console.error(`post-edit: the hook failed (${e instanceof Error ? e.message : String(e)}). The file was not checked.`)
  process.exit(1)
}
