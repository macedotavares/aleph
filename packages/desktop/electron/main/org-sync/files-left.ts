// The files a block leaves behind when it moves, beside the file of the
// parent it left: the files it started where it was. The writer
// (`./org-writer.ts`, `touchedFiles`) renders each again, and a file no node
// takes any more is removed.

import type { Database } from 'better-sqlite3'
import { SHARED_BLOCK_ID, monthFile, sharedFile, startsSharedFile, yearFile } from '@aleph/org'
import { readMonthHeading, readYearHeading } from '@aleph/shared'
import { statement } from '../db/statements.js'

/** A date that moved leaves the file it started, and a year its months'. */
export function dateFilesLeft(db: Database, moved: readonly string[]): string[] {
  const paths: string[] = []
  if (moved.length === 0) return paths
  const text = statement(db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true })
  const children = statement(db, 'SELECT block_id FROM placements WHERE parent_id = ?', { pluck: true })
  for (const id of moved) {
    const content = (text.get(id) as string | undefined) ?? ''
    const month = readMonthHeading(content)
    if (month !== null) paths.push(monthFile(month.y, month.m))
    const y = readYearHeading(content)
    if (y === null) continue
    paths.push(yearFile(y))
    for (const child of children.all(id) as string[]) {
      const m = readMonthHeading((text.get(child) as string | undefined) ?? '')
      if (m !== null && m.y === y) paths.push(monthFile(y, m.m))
    }
  }
  return paths
}

/**
 * A node that left the Shared node leaves its file in `shared/`, which no
 * node takes then (docs/plans/shared-node-live.md, D8). `lists` holds the
 * parents whose lists the writes changed, and `gone` the blocks they moved or
 * trashed: none of their files is named while the Shared node's list stands.
 */
export function sharedFilesLeft(lists: ReadonlySet<string>, gone: readonly string[]): string[] {
  return lists.has(SHARED_BLOCK_ID) ? gone.filter(startsSharedFile).map(sharedFile) : []
}
