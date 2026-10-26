// What a row made under a block takes (P4, docs/plans/p4-instant-row-move.md):
// the child tags of the block's tags (./tag-children.ts in the main
// process), read ahead as the caret settles, beside its rows. Enter makes
// its row at the key where the block gives none; a child tag brings a
// Template, a task's box or a field's default with it, which the main
// process makes, so Enter there goes the main process's way.

import type { Changes } from './land-changes.js'
import { localDataService } from '../services/local-data-service.js'

const known = new Map<string, readonly string[]>()

/** The tags a row made under `blockId` takes, as read; undefined before its read. */
export function childTagsKnown(blockId: string): readonly string[] | undefined {
  return known.get(blockId)
}

/** Read what a row made under each of `ids` takes, those not read yet. */
export function readChildTags(ids: readonly string[]): void {
  const asked = [...new Set(ids)].filter((id) => !known.has(id))
  if (asked.length === 0) return
  localDataService.childTagsUnder(asked).then(
    (m) => { for (const id of asked) known.set(id, m[id] ?? []) },
    () => {},
  )
}

/** The blocks read again at once when a tag change forgets the reads: the latest ones, where the caret has been. */
const REREAD = 16

/**
 * A landing's changes: a tag added or taken off, or a tag's settings
 * changed, may change what a row made anywhere takes, and the reads go.
 * The latest are read again at once, so the next Enter beside the caret
 * still paints at the key, where it would wait for the caret to settle
 * anew (the probe's paste after a tag, 2026-10-26).
 */
export function forgetChildTags(changes: Pick<Changes, 'all' | 'tags' | 'tagNames' | 'globals'>): void {
  if (!(changes.all || changes.tags.size > 0 || changes.tagNames.size > 0 || changes.globals.size > 0)) return
  const latest = [...known.keys()].slice(-REREAD)
  known.clear()
  readChildTags(latest)
}
