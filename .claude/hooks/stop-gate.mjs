#!/usr/bin/env node
// Stop hook (docs/quality/gates.md, The Claude Code hooks): when a session is
// about to end, runs the ratchet and the checks of the commit hook on the files
// this session edited (the list post-edit.mjs keeps) that the working tree
// changed since HEAD, and keeps the session going until they pass. A session
// that edited none through the tools has nothing held. The checks are the jobs of lefthook.yml, by the same names.
//
// A session cannot be trapped here. The hook ends the session, and says so,
// when (a) its 50-second budget runs out, (b) a check cannot run (a tool is not
// installed, a script is missing), (c) the hook itself fails, or (d) the same
// failure came back three times in a row. Claude Code adds its own cap: after
// eight continuations in a row it ends the turn. A tree no change has touched
// since the last pass is not checked again.
//
// Contract: input on stdin as JSON (`session_id`, `cwd`, `stop_hook_active`).
// Keeping the session going is exit 0 with `{"decision":"block","reason":…}` on
// stdout; letting it end is exit 0 with no `decision`, and a `systemMessage`
// (shown to the person) where the hook has something to say.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { findRoot, readEdited, readInput, sessionKey, stateDir } from './io.mjs'
import { changedFiles, findBin, run } from '../../scripts/quality/hooks/lib.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const BUDGET_MS = Number(process.env.ALEPH_STOP_BUDGET_MS ?? 50_000)
/** A failure that comes back this many times with no change is let through. */
const MAX_TRIES = Number(process.env.ALEPH_STOP_MAX_TRIES ?? 3)

const say = (o) => process.stdout.write(JSON.stringify(o))
const sha = (s) => createHash('sha1').update(s).digest('hex')

/** The checks, by the name of the lefthook job that runs the same thing. Each says whether it applies and what it runs. */
export function checksFor(root, changed, scripts) {
  const ts = changed.filter((f) => /^packages\/.*\.(ts|tsx)$/.test(f) && !f.endsWith('.d.ts'))
  const fmt = changed.filter((f) => /\.(ts|tsx|mjs)$/.test(f))
  const configs = (names) => changed.some((f) => names.includes(f))
  const bin = (name) => findBin(root, name)
  const tool = (name, args) => {
    const b = bin(name)
    return b === null ? { missing: name } : { cmd: b, args }
  }
  const out = []
  if (ts.length > 0) out.push({ name: 'eslint', cmd: process.execPath, args: [path.join(scripts, 'lint-files.mjs'), ...ts] })
  if (fmt.length > 0) out.push({ name: 'prettier', cmd: process.execPath, args: [path.join(scripts, 'format-check.mjs'), ...fmt] })
  if (ts.length > 0) out.push({ name: 'typecheck', cmd: process.execPath, args: [path.join(scripts, 'typecheck-changed.mjs'), ...ts] })
  const touchesCode = ts.length > 0 || changed.some((f) => f.endsWith('package.json'))
  const has = (f) => fs.existsSync(path.join(root, f))
  if (has('knip.json') && (touchesCode || configs(['knip.json']))) out.push({ name: 'knip', ...tool('knip', ['--no-progress']) })
  if (has('.dependency-cruiser.cjs') && (ts.length > 0 || configs(['.dependency-cruiser.cjs', '.dependency-cruiser-known-violations.json'])))
    out.push({ name: 'depcruise', ...tool('depcruise', ['packages', '--ignore-known']) })
  if (has('.jscpd.json') && (ts.length > 0 || configs(['.jscpd.json', '.jscpd-baseline.json'])))
    out.push({ name: 'jscpd', ...tool('jscpd', ['--baseline', '.jscpd-baseline.json', '--fail-on-new-clones']) })
  const depsFiles = ['pnpm-lock.yaml', 'docs/dependencies.md', 'docs/quality/dependencies-known.json']
  const deps = path.resolve(scripts, '..', 'check-dependencies.ts')
  if (fs.existsSync(deps) && has('docs/dependencies.md') && changed.some((f) => f.endsWith('package.json') || depsFiles.includes(f)))
    out.push({ name: 'dependencies', ...tool('tsx', [deps]) })
  out.push({ name: 'gitleaks', cmd: process.execPath, args: [path.join(scripts, 'gitleaks.mjs'), '--working'] })
  const readmes = path.resolve(scripts, '..', 'check-readmes.ts')
  if (fs.existsSync(readmes) && has('docs/quality/readme-rules.json') && changed.some((f) => f.startsWith('packages/')))
    out.push({ name: 'readmes', ...tool('tsx', [readmes]) })
  const start = path.resolve(scripts, '..', 'start-budget.ts')
  if (fs.existsSync(start) && changed.includes('CLAUDE.md')) out.push({ name: 'start', ...tool('tsx', [start]) })
  const ratchet = path.resolve(scripts, '..', 'ratchet.ts')
  if (fs.existsSync(ratchet)) out.push({ name: 'ratchet', ...tool('tsx', [ratchet, '--skip-rises', '--only', ...ts]) })
  return out
}

function readState(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    // why: no state yet is the first run of this session
    return {}
  }
}

async function main() {
  const input = await readInput()
  const root = findRoot(input?.cwd ?? process.cwd())
  if (root === null) return
  // Only the files this session edited through the tools: another session's uncommitted work is not this one's to fix.
  const mine = readEdited(input?.session_id, root)
  const changed = changedFiles(root).filter((f) => mine.has(f))
  if (changed.length === 0) return

  const head = (await run('git', ['rev-parse', 'HEAD'], { cwd: root })).stdout.trim()
  const fingerprint = sha(
    [
      head,
      ...changed.map((f) => {
        const s = fs.statSync(path.join(root, f))
        return `${f}:${s.size}:${Math.round(s.mtimeMs)}`
      }),
    ].join('\n'),
  )
  const stateFile = path.join(stateDir(), `aleph-stop-gate-${sessionKey(input?.session_id, root)}.json`)
  const state = readState(stateFile)
  if (state.passed === fingerprint) return

  const scripts = fs.existsSync(path.join(root, 'scripts/quality/hooks'))
    ? path.join(root, 'scripts/quality/hooks')
    : path.resolve(HERE, '../../scripts/quality/hooks')
  const started = Date.now()
  const checks = checksFor(root, changed, scripts)
  const results = await Promise.all(
    checks.map(async (c) => {
      if (c.missing !== undefined) return { name: c.name, note: `${c.missing} is not installed here: not run` }
      const left = Math.max(100, BUDGET_MS - (Date.now() - started))
      const r = await run(c.cmd, c.args, { cwd: root, timeoutMs: left })
      if (r.timedOut) return { name: c.name, note: `cut off after ${Math.round(BUDGET_MS / 1000)} s` }
      if (c.name === 'ratchet' && r.status === 2) return { name: c.name, note: `could not run: ${(r.stderr || r.stdout).trim().split('\n').pop()}` }
      return { name: c.name, status: r.status, output: (r.stdout + r.stderr).trim() }
    }),
  )
  const notes = results.filter((r) => r.note !== undefined).map((r) => `${r.name}: ${r.note}`)
  const failed = results.filter((r) => r.status !== undefined && r.status !== 0)

  if (failed.length === 0) {
    fs.writeFileSync(stateFile, JSON.stringify({ passed: fingerprint }))
    if (notes.length > 0)
      say({ systemMessage: `Stop gate: no check failed, and some did not run (${notes.join('; ')}). Run pnpm lint and pnpm check:ratchet before you commit.` })
    return
  }

  const signature = sha(failed.map((f) => `${f.name}\n${f.output}`).join('\n'))
  const tries = state.failing?.signature === signature ? state.failing.tries + 1 : 1
  fs.writeFileSync(stateFile, JSON.stringify({ failing: { signature, tries } }))
  const names = failed.map((f) => f.name).join(', ')
  if (tries > MAX_TRIES) {
    say({
      systemMessage: `Stop gate: ${names} still fail after ${MAX_TRIES} tries with no change, so the session ends here with them failing. Run the same checks (lefthook run pre-commit, pnpm check:ratchet) and fix them before a commit.`,
    })
    return
  }
  const body = failed
    .map((f) => `== ${f.name} (exit ${f.status})\n${f.output.split('\n').slice(0, 60).join('\n')}`)
    .join('\n\n')
    .slice(0, 9000)
  say({
    decision: 'block',
    reason:
      `The gates fail on what this session changed (${names}), so it is not done. Fix what they report, then finish. ` +
      `A gate that is wrong is for the user to change: say so and stop. Attempt ${tries} of ${MAX_TRIES}; after that the session ends with the failure still there.\n\n${body}` +
      (notes.length > 0 ? `\n\nNot run: ${notes.join('; ')}` : ''),
  })
}

// A hook that fails, or runs out of time, lets the session end and says so.
async function guarded() {
  const guard = setTimeout(() => {
    say({
      systemMessage: `Stop gate: it ran past its budget (${Math.round((BUDGET_MS + 8000) / 1000)} s) and was cut off, so nothing was held. Run pnpm check:ratchet and lefthook run pre-commit before you commit.`,
    })
    process.exit(0)
  }, BUDGET_MS + 8000)
  try {
    await main()
  } catch (e) {
    say({
      systemMessage: `Stop gate: the hook failed (${e instanceof Error ? e.message : String(e)}), so nothing was held. Run pnpm check:ratchet and lefthook run pre-commit before you commit.`,
    })
  }
  clearTimeout(guard)
  process.exit(0)
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await guarded()
