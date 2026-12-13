// What the hook scripts share: reading the JSON Claude Code sends on stdin,
// finding the repository a path belongs to without starting git, and the
// per-session state folder (the stop gate's state and the list of edited files).
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** The hook's input: one JSON object on stdin. Returns null when stdin is empty or is not JSON. */
export async function readInput() {
  const chunks = []
  for await (const c of process.stdin) chunks.push(c)
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (text === '') return null
  try {
    const v = JSON.parse(text)
    return typeof v === 'object' && v !== null ? v : null
  } catch {
    // why: a hook that cannot read its input says so and lets the tool run (the caller reports it)
    return null
  }
}

/**
 * The top folder of the checkout holding `target` (a file or folder, which may not exist yet): the nearest ancestor
 * with a `.git`. With none, a folder that holds Aleph's checkout as `aleph/`: a cloud session with two repositories
 * starts in the folder above their checkouts (docs/plans/lighter-process.md, item 4).
 */
export function findRoot(target) {
  const start = path.resolve(target)
  let dir = start
  for (;;) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir
    const up = path.dirname(dir)
    if (up === dir) break
    dir = up
  }
  const aleph = path.join(start, 'aleph')
  return fs.existsSync(path.join(aleph, '.git')) ? aleph : null
}

/** The folder of the stop gate's state and of each session's list of edited files. */
export const stateDir = () => process.env.ALEPH_STOP_STATE_DIR ?? os.tmpdir()

/** The key a session's files carry in the state folder: its id and the checkout it works in. */
export const sessionKey = (sessionId, root) =>
  createHash('sha1')
    .update(`${sessionId ?? 'none'}:${root}`)
    .digest('hex')
    .slice(0, 16)

const editedFile = (sessionId, root) => path.join(stateDir(), `aleph-stop-edited-${sessionKey(sessionId, root)}.txt`)

/** Adds a repo-relative path to the list of files this session edited through the tools. */
export function recordEdit(sessionId, root, rel) {
  fs.appendFileSync(editedFile(sessionId, root), `${rel}\n`)
}

/** The files this session edited through the tools. A session that edited none has no list: empty. */
export function readEdited(sessionId, root) {
  try {
    return new Set(
      fs
        .readFileSync(editedFile(sessionId, root), 'utf8')
        .split('\n')
        .filter((l) => l !== ''),
    )
  } catch {
    // why: no list is a session that edited nothing through the tools
    return new Set()
  }
}
