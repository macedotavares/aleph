// What the three hook scripts share: reading the JSON Claude Code sends on
// stdin, and finding the repository a path belongs to without starting git.
import fs from 'node:fs'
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

/** The top folder of the checkout holding `target` (a file or folder, which may not exist yet): the nearest ancestor with a `.git`. */
export function findRoot(target) {
  let dir = path.resolve(target)
  for (;;) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir
    const up = path.dirname(dir)
    if (up === dir) return null
    dir = up
  }
}
