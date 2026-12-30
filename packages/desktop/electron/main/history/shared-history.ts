// A shared node's page in History (docs/plans/shared-node.md, SN5): the same
// list, the same past page and the same Restore as any node's, from the
// versions its document holds (`services/shared-versions.ts`) and not from the
// workspace's repository. Restore writes each row's text into the document as
// an edit of this person's, so it reaches everyone in the node as typing
// does. Rows added, moved or deleted come with step 1c of
// docs/plans/network-1-people.md: no version differs in them yet.

import { isSharedVersionId, SHARED_VIEW_ONLY, type NodeVersion, type RestoreReceipt } from '@aleph/shared'
import { AppError, type Ctx } from '../services/context.js'
import { sharedLockOf, sharedNodeOf } from '../services/shared-guard.js'
import { sharedVersions, type SharedVersionsPort } from '../services/shared-versions.js'
import { subtreeIds } from './subtree.js'

const NOT_HERE = 'That version is not in this node’s history.'

/** The versions of a node's own document, for a row of a shared node; null for any other row. */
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

/** The shared node `blockId` is a row of, with the port that keeps its versions; refused where there is neither. */
function keeperOf(ctx: Ctx, blockId: string): { node: string; port: SharedVersionsPort } {
  const node = sharedNodeOf(ctx.db, blockId)
  const port = sharedVersions(ctx.db)
  if (node === null || port === null) throw AppError.notFound(NOT_HERE)
  return { node, port }
}

/** What a version of a shared node held, and what it changed. */
export function sharedVersionAt(ctx: Ctx, version: string, blockId: string): { texts: Map<string, string>; rows: readonly string[] } {
  const { node, port } = keeperOf(ctx, blockId)
  const held = port.at(node, version)
  if (held === null) throw AppError.notFound(NOT_HERE)
  return held
}

/** The version of a shared node a scope names (`VersionIndexes.openShared`), or null for the scope of any other. */
export function sharedVersionIn(scope: string): string | null {
  const version = scope.slice(0, scope.lastIndexOf(':'))
  return isSharedVersionId(version) ? version : null
}

function assertMayWrite(ctx: Ctx, id: string): void {
  if (sharedLockOf(ctx.db, id) === 'none') throw AppError.invalidInput(SHARED_VIEW_ONLY)
}

/** Restore on the page `pageId`: each of its rows reads as it did in the version, for everyone in the node. */
export async function restoreSharedVersion(ctx: Ctx, version: string, pageId: string): Promise<RestoreReceipt> {
  assertMayWrite(ctx, pageId)
  const { node, port } = keeperOf(ctx, pageId)
  const texts = await port.restore(node, version, subtreeIds(ctx.db, pageId))
  if (texts === null) throw AppError.notFound(NOT_HERE)
  return {
    blocks: texts.map(({ id }) => id),
    parents: [],
    before: {},
    after: {},
    restored: texts.length,
    copied: 0,
    unfiled: [],
    left: [],
    shared: { node, texts },
  }
}

/** Undo or redo of a shared node's Restore: this person's texts, with what others typed since left where it is. */
export async function applySharedReceipt(ctx: Ctx, { node, texts }: NonNullable<RestoreReceipt['shared']>, side: 'before' | 'after'): Promise<void> {
  assertMayWrite(ctx, node)
  const from = side === 'before' ? 'after' : 'before'
  const wrote = await sharedVersions(ctx.db)?.rewrite(
    node,
    texts.map((row) => ({ id: row.id, text: row[side], base: row[from] })),
  )
  if (wrote !== true) throw AppError.notFound('This node isn’t shared with you any more.')
}
