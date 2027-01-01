// The notices of shared nodes that ended for this person (docs/plans/kept-copy.md, decision 14): each node that is
// no longer shared with them, with the id its copy takes where the room's log names one (`Endings.list` says whether
// the index holds that copy), told once on this computer and held until they answer it, also when the ending was learned while no window was open. A file in app data beside the nodes'
// folders, `shared/endings.json`, since the node's document and its owner's card leave the computer with the sharing.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SharedEnding } from '@aleph/shared'
import { writeStaged } from '../identity/store.js'

const FILE = 'endings.json'

const isText = (value: unknown): value is string => typeof value === 'string'

/** One notice as the file holds it, or null for an entry that isn't one. */
function noticeOf(value: unknown): SharedEnding | null {
  if (typeof value !== 'object' || value === null) return null
  const { node, title, owner, ownerName, copy } = value as Record<string, unknown>
  if (!isText(node) || !isText(title) || !(owner === null || isText(owner)) || !(copy === null || isText(copy))) return null
  return { node, title, owner, copy, ...(isText(ownerName) ? { ownerName } : {}) }
}

/** The notices kept, oldest first. */
export function readNotices(indexDir: string): SharedEnding[] {
  const path = join(indexDir, 'shared', FILE)
  if (!existsSync(path)) return []
  try {
    const json = JSON.parse(readFileSync(path, 'utf8')) as unknown
    return Array.isArray(json) ? json.flatMap((one) => noticeOf(one) ?? []) : []
  } catch {
    // why: a file that isn't JSON tells of no ending; the copies themselves are in the index.
    return []
  }
}

function write(indexDir: string, notices: readonly SharedEnding[]): void {
  writeStaged(join(indexDir, 'shared'), FILE, `${JSON.stringify(notices)}\n`)
}

/** Keeps `notice`, in place of one kept already for its node. */
export function addNotice(indexDir: string, notice: SharedEnding): void {
  write(indexDir, [...readNotices(indexDir).filter(({ node }) => node !== notice.node), notice])
}

/** The notice of `node` answered: it is told no more. */
export function dropNotice(indexDir: string, node: string): void {
  const notices = readNotices(indexDir)
  const left = notices.filter((one) => one.node !== node)
  if (left.length !== notices.length) write(indexDir, left)
}
