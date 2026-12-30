// Who shared each node this person keeps a copy of (docs/plans/network.md, rule 19: a copy names its author). The
// owner's name is on their card in the node's document, which leaves this computer when the sharing ends, so the name
// is kept here as the document goes: a file in app data beside the nodes' folders, of public names by block id.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeStaged } from '../identity/store.js'

const FILE = 'ended.json'

/** The names kept, by the node's block id. */
export function endedNames(indexDir: string): Record<string, string> {
  const path = join(indexDir, 'shared', FILE)
  if (!existsSync(path)) return {}
  try {
    const json = JSON.parse(readFileSync(path, 'utf8')) as unknown
    if (typeof json !== 'object' || json === null) return {}
    return Object.fromEntries(Object.entries(json).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
  } catch {
    // why: a file that isn't JSON names nobody, and the copy shows without its author's name.
    return {}
  }
}

/** Keeps `name` for `node`, or forgets the node's with `null`. */
export function keepEndedName(indexDir: string, node: string, name: string | null): void {
  const names = endedNames(indexDir)
  if (name === null && !(node in names)) return
  const next = Object.fromEntries(Object.entries(names).filter(([id]) => id !== node))
  if (name !== null) next[node] = name
  writeStaged(join(indexDir, 'shared'), FILE, `${JSON.stringify(next)}\n`)
}
