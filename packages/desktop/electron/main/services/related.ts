// Related blocks (RB1, docs/plans/related-blocks.md): under a page's
// References, the blocks closest to it in meaning that nothing ties to it
// yet, so what is left are connections still to make.
//
// The worker ranks by the page's vector: its own stored one, plus a decayed
// mean per level of its descendants' (`rankVector`, Miguel's answers of
// 2026-10-16: computed per query, no table). This side says which blocks
// make each level, and leaves out what the page already has: itself, its
// ancestors and descendants, every sibling (the Library's nodes and a day's
// rows included), what it or a row under it links to and what links to it,
// by text or by a field's value, the Trash, the anchors and the calendar's
// own headings, a row that is only a file, and a block with too little text
// of its own. A result inside another result gives way to the nearer of the
// two. No Related on a day's heading.

import { ANCHOR_BLOCK_IDS, RELATED_CONFIG, plainInline, type ReferenceEntry, type RelatedBlocks, type RelatedTunables } from '@aleph/shared'
import type { Ctx } from './context.js'
import { getBlockRows } from './blocks.js'
import { isCalendarBlock } from './calendar-blocks.js'
import { extractInlineLinkTargets, renderInlineLinks } from './graph.js'
import { buildAncestorPaths, completeRows, pathParentId } from './placements.js'

const live = 'NOT IN (SELECT block_id FROM trash)'

/** A row whose whole text is one link stands for its target, as an embed does. */
const SOLE_LINK = /^\s*\[\[id:([0-9a-fA-F-]{36})\](?:\[(?:[^\]]|\](?!\]))*\])?\]\s*$/

/** A row whose whole text is one file (a pasted image, a PDF): no words to be near. */
const SOLE_FILE = /^\s*\[\[file:[^\]]+\](?:\[(?:[^\]]|\](?!\]))*\])?\]\s*$/

/**
 * The page's descendants, a level a list, `depth` levels down, each block
 * once (a block placed twice is counted where it is first reached). A child
 * that is one link stands for its target, whose children count from there
 * within what is left of the depth. The Trash is left out.
 */
export function subtreeLevels(ctx: Ctx, blockId: string, depth: number = RELATED_CONFIG.subtreeMaxDepth): string[][] {
  const children = ctx.db.prepare(
    `SELECT p.block_id AS id, b.content AS content FROM placements p JOIN blocks b ON b.id = p.block_id
       WHERE p.parent_id = ? AND p.block_id ${live} ORDER BY p.position`,
  )
  const seen = new Set<string>([blockId])
  const levels: string[][] = []
  let frontier = [blockId]
  for (let d = 0; d < depth && frontier.length > 0; d++) {
    const level: string[] = []
    for (const parent of frontier) {
      for (const row of children.all(parent) as Array<{ id: string; content: string }>) {
        const link = SOLE_LINK.exec(row.content)
        const id = link?.[1] ?? row.id
        if (seen.has(id)) continue
        seen.add(id)
        level.push(id)
      }
    }
    if (level.length === 0) break
    levels.push(level)
    frontier = level
  }
  return levels
}

/** Every block above any place of `blockId`, the anchors included. */
export function ancestorsOf(ctx: Ctx, blockId: string): Set<string> {
  const rows = ctx.db
    .prepare(
      `WITH RECURSIVE up(id) AS (
         SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL
         UNION SELECT p.parent_id FROM placements p JOIN up ON p.block_id = up.id WHERE p.parent_id IS NOT NULL
       ) SELECT id FROM up`,
    )
    .pluck()
    .all(blockId) as string[]
  return new Set(rows)
}

/** What the page already has: itself, its tree, its siblings, its links and its fields' both ways. */
export function tiedTo(ctx: Ctx, blockId: string): Set<string> {
  const { db } = ctx
  const tied = new Set<string>([blockId])
  for (const id of ancestorsOf(ctx, blockId)) tied.add(id)
  const below = db
    .prepare(
      `WITH RECURSIVE down(id) AS (
         SELECT block_id FROM placements WHERE parent_id = ?
         UNION SELECT p.block_id FROM placements p JOIN down ON p.parent_id = down.id
       ) SELECT id FROM down`,
    )
    .pluck()
    .all(blockId) as string[]
  for (const id of below) tied.add(id)
  const siblings = db
    .prepare('SELECT block_id FROM placements WHERE parent_id IN (SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL)')
    .pluck()
    .all(blockId) as string[]
  for (const id of siblings) tied.add(id)
  // Its links, and its rows' (an embed among them): connections it has.
  const contentOf = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck()
  for (const holder of [blockId, ...below]) {
    const content = (contentOf.get(holder) as string | undefined) ?? ''
    for (const id of extractInlineLinkTargets(content)) tied.add(id)
  }
  const linkingHere = db
    .prepare("SELECT source_id FROM block_links WHERE target = ? AND kind = 'id' AND source_kind = 'block'")
    .pluck()
    .all(blockId) as string[]
  for (const id of linkingHere) tied.add(id)
  const values = db
    .prepare(
      `SELECT bpv.ref_block_id FROM block_property_values bpv JOIN block_properties bp ON bp.id = bpv.property_id
         WHERE bp.block_id = ? AND bpv.ref_block_id IS NOT NULL`,
    )
    .pluck()
    .all(blockId) as string[]
  for (const id of values) tied.add(id)
  const holders = db
    .prepare(
      `SELECT bp.block_id FROM block_property_values bpv JOIN block_properties bp ON bp.id = bpv.property_id
         WHERE bpv.ref_block_id = ?`,
    )
    .pluck()
    .all(blockId) as string[]
  for (const id of holders) tied.add(id)
  return tied
}

/** Whether a block may be suggested at all, whatever page asks. */
export function suggestible(ctx: Ctx, blockId: string, content: string, config: RelatedTunables = RELATED_CONFIG): boolean {
  if (ANCHOR_BLOCK_IDS.has(blockId) || isCalendarBlock(ctx.db, blockId)) return false
  if (SOLE_LINK.test(content) || SOLE_FILE.test(content)) return false
  return plainInline(renderInlineLinks(content)).trim().length >= config.minCandidateChars
}

/** The page's Related section: the nearest blocks nothing ties to it, nearest first. */
export async function getRelated(ctx: Ctx, blockId: string, config: RelatedTunables = RELATED_CONFIG): Promise<RelatedBlocks> {
  const none: RelatedBlocks = { entries: [], indexing: false }
  const semantic = ctx.semantic
  if (semantic === undefined) return none
  if (ANCHOR_BLOCK_IDS.has(blockId) || isCalendarBlock(ctx.db, blockId)) return none
  const status = await semantic.status().catch(() => null)
  const indexing = status !== null && (status.indexing || status.indexed < status.total)

  const tied = tiedTo(ctx, blockId)
  // The nearest are often the page's own rows, so the read reaches past
  // them: the candidates are the nearest that aren't tied, up to candidateK.
  const reach = Math.min(config.candidateK + tied.size, 5000)
  const hits = await semantic
    .related(blockId, subtreeLevels(ctx, blockId, config.subtreeMaxDepth), config.subtreeDecay, reach)
    .catch(() => [])
  const contentOf = ctx.db.prepare(`SELECT content FROM blocks WHERE id = ? AND id ${live}`).pluck()
  const candidates: Array<{ id: string; score: number }> = []
  for (const hit of hits) {
    if (tied.has(hit.blockId) || hit.score < config.minScore) continue
    const content = contentOf.get(hit.blockId) as string | undefined
    if (content === undefined || !suggestible(ctx, hit.blockId, content, config)) continue
    candidates.push({ id: hit.blockId, score: hit.score })
    if (candidates.length === config.candidateK) break
  }

  // A result inside another (or holding it) gives way to the nearer one.
  const kept: Array<{ id: string; above: Set<string> }> = []
  for (const c of candidates) {
    const above = ancestorsOf(ctx, c.id)
    if (kept.some((k) => above.has(k.id) || k.above.has(c.id))) continue
    kept.push({ id: c.id, above })
    if (kept.length === config.limit) break
  }

  const rows = getBlockRows(ctx, kept.map((k) => k.id))
  const ordered = kept.flatMap((k) => {
    const row = rows.get(k.id)
    return row === undefined ? [] : [row]
  })
  const starts = ordered.map((r) => pathParentId(ctx, r.block.id, r.placement.parentId))
  const paths = buildAncestorPaths(ctx, starts)
  const entries: ReferenceEntry[] = ordered.map((r, i) => {
    const start = starts[i]
    return {
      block: r.block,
      placement: r.placement,
      placementCount: r.placementCount,
      referenceCount: r.referenceCount,
      ancestors: start === null || start === undefined ? [] : (paths.get(start) ?? []),
    }
  })
  // Each as a row its list brought (EA6): Related is read again at every
  // pause until EA9.
  return { entries: completeRows(ctx, entries), indexing }
}
