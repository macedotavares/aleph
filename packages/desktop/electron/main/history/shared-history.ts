// A shared node's page in History (docs/plans/shared-node.md, SN5): the same
// list, the same past page and the same Restore as any node's, from the
// versions its document holds (`services/shared-versions.ts`) and not from the
// workspace's repository. Restore writes each row's text as an edit of this
// person's, so it reaches everyone in the node as typing does. Rows added,
// moved or deleted come with SN2: no version differs in them yet.

import type { NodeVersion, RestoreReceipt } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { updateBlock } from '../services/block-edits.js'
import { AppError, type Ctx } from '../services/context.js'
import { sharedLockOf, sharedNodeOf } from '../services/shared-guard.js'
import { sharedVersions } from '../services/shared-versions.js'
import { subtreeIds } from './subtree.js'

/** The versions of a node's own document, for a row of a shared node; null for a row of nobody else's. */
export function sharedNodeVersions(ctx: Ctx, blockId: string): NodeVersion[] | null {
  const node = sharedNodeOf(ctx.db, blockId)
  const versions = node === null ? null : (sharedVersions(ctx.db)?.list(node) ?? null)
  if (versions === null) return null
  const under = subtreeIds(ctx.db, blockId)
  under.delete(blockId)
  return versions.flatMap(({ id, at, by, rows }, i) => {
    const first = i === versions.length - 1
    const self = first || rows.includes(blockId)
    const changed = rows.filter((row) => under.has(row)).length
    // A row's own history leaves out what changed elsewhere in the node.
    return self || changed > 0 ? [{ commit: id, at, writer: 'aleph' as const, first, self, changed, by }] : []
  })
}

/** What a version of a shared node held, and what it changed. */
export function sharedVersionAt(ctx: Ctx, version: string, blockId: string): { texts: Map<string, string>; rows: string[] } {
  const node = sharedNodeOf(ctx.db, blockId)
  const port = sharedVersions(ctx.db)
  const texts = node === null ? null : (port?.textsAt(node, version) ?? null)
  if (node === null || texts === null) throw AppError.notFound('That version is not in this node’s history.')
  return { texts, rows: port?.list(node)?.find(({ id }) => id === version)?.rows ?? [] }
}

const textOf = (db: Database, id: string): { content: string; type: string | null } | undefined =>
  statement(db, 'SELECT content, type FROM blocks WHERE id = ?').get(id) as { content: string; type: string | null } | undefined

/** Each row's text set to `text`, where it reads otherwise, as an edit made here. */
function write(ctx: Ctx, rows: ReadonlyArray<{ id: string; text: string }>): void {
  ctx.db.transaction(() => {
    for (const { id, text } of rows) {
      const now = textOf(ctx.db, id)
      if (now !== undefined && now.content !== text) updateBlock(ctx, id, text, now.type)
    }
  })()
}

export function restoreSharedVersion(ctx: Ctx, version: string, pageId: string): RestoreReceipt {
  if (sharedLockOf(ctx.db, pageId) === 'none') throw AppError.invalidInput('You can only view this node.')
  const { texts } = sharedVersionAt(ctx, version, pageId)
  const shared = [...subtreeIds(ctx.db, pageId)].flatMap((id) => {
    const [before, after] = [textOf(ctx.db, id)?.content, texts.get(id)]
    return before === undefined || after === undefined || before === after ? [] : [{ id, before, after }]
  })
  write(
    ctx,
    shared.map(({ id, after }) => ({ id, text: after })),
  )
  return { blocks: shared.map(({ id }) => id), parents: [], before: {}, after: {}, restored: shared.length, copied: 0, shared }
}

/** Undo or redo of a shared node's Restore, an edit made here as the Restore was. */
export function applySharedReceipt(ctx: Ctx, rows: NonNullable<RestoreReceipt['shared']>, side: 'before' | 'after'): void {
  write(
    ctx,
    rows.map((row) => ({ id: row.id, text: row[side] })),
  )
}
