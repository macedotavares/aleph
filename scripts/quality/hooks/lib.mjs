// Helpers the commit hooks and the Claude Code hooks share (docs/quality/gates.md).
// Plain JavaScript with no dependency of its own: a hook starts in a fraction of
// a second and runs where the repo's packages may not be installed yet.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** The repository's top folder as seen from `cwd`. */
export function repoRoot(cwd = process.cwd()) {
  return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8' }).trim()
}

/** A path from the repo root with `/`, whether it came absolute or relative to `cwd`. */
export function relative(root, file, cwd = root) {
  const abs = path.isAbsolute(file) ? file : path.resolve(cwd, file)
  return path.relative(root, abs).split(path.sep).join('/')
}

/** Runs a command; resolves with its status and output, never rejects. `timeoutMs` kills it and says so. */
export function run(cmd, args, { cwd, env = {}, timeoutMs = 0, stdin } = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: [stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] })
    const out = []
    const err = []
    let timedOut = false
    const timer = timeoutMs > 0 ? setTimeout(() => ((timedOut = true), child.kill('SIGKILL')), timeoutMs) : null
    child.stdout.on('data', (d) => out.push(d))
    child.stderr.on('data', (d) => err.push(d))
    child.on('error', (e) => {
      if (timer) clearTimeout(timer)
      resolve({ status: -1, stdout: '', stderr: String(e.message), timedOut: false })
    })
    child.on('close', (status) => {
      if (timer) clearTimeout(timer)
      resolve({ status: status ?? -1, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8'), timedOut })
    })
    if (stdin !== undefined) child.stdin.end(stdin)
  })
}

/** A file as HEAD holds it, or null where HEAD has none. */
export function headText(root, rel) {
  try {
    return execFileSync('git', ['show', `HEAD:${rel}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 })
  } catch {
    // why: a file HEAD does not hold is an answer (a new file), and no failure
    return null
  }
}

/** A binary the repo or the machine provides: the repo's node_modules first, then those of the checkout this script sits in (a worktree may have none), then QUALITY_TOOLS, then the PATH. */
export function findBin(root, name) {
  const own = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../node_modules/.bin', name)
  const candidates = [path.join(root, 'node_modules', '.bin', name), own]
  if (process.env.QUALITY_TOOLS)
    candidates.push(path.join(process.env.QUALITY_TOOLS, 'node_modules', '.bin', name), path.join(process.env.QUALITY_TOOLS, 'bin', name))
  for (const c of candidates) if (fs.existsSync(c)) return c
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    const p = path.join(dir, name)
    if (dir && fs.existsSync(p)) return p
  }
  return null
}

/** The files the working tree changed against HEAD (modified, added, renamed) and the new ones git has not seen, relative to the root. */
export function changedFiles(root) {
  const a = execFileSync('git', ['diff', '--name-only', '--diff-filter=ACMR', '-z', 'HEAD'], { cwd: root, encoding: 'utf8' })
  const b = execFileSync('git', ['ls-files', '--others', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8' })
  return [...new Set((a + b).split('\0').filter(Boolean))].filter((f) => fs.existsSync(path.join(root, f))).sort()
}
