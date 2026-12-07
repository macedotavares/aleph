// Related blocks (RB1, docs/plans/related-blocks.md): under a page's
// References, the blocks closest to it in meaning that nothing ties to it
// yet, so what is left are connections still to make.
//
// The worker ranks by the page's vector: its own stored one, plus a decayed
// mean per level of its descendants' (`rankVector`, Miguel's answers of
// 2026-10-16: computed per query, no table). This side says which blocks
// make each level, and leaves out what the page already has: itself, its
// ancestors and descendants, every sibling in its own places in the outline
// (a day's rows and a list's included, the Library's filing left out, his
// answer of 2026-11-21), what it or a row under it links to and what links
// to it, by text or by a field's value, the Trash, the anchors and the calendar's
// own headings, a row that is only a file, and a block with too little text
// of its own. A result inside another result gives way to the nearer of the
// two. No Related on a day's heading.
//
// Miguel's answers of 2026-11-13 and 2026-11-15: a result inside a tagged
// item (a Status line, an answer, a meeting's note) climbs to its nearest
// tagged parent before those rules run, once however many of its rows
// matched, so an item tied to the page stays out; and a page whose own
// text and rows hold under `minQueryChars` characters asks for nothing,
// since a few words' vector sits near everything. Nothing below `minScore`
// is listed (0.88, his answer of 2026-11-16). And what Unlinked mentions
// lists stays out (his Inbox, 2026-11-16): a block that holds the page's
// name scores near it for that name alone, and the page shows it already.
// So does a tagged item whose row the page lists, under Mentioned in,
// Appears as or Unlinked mentions (his answer of the same day): Related
// would list that item for its row, and the page shows it through the row.

import { ANCHOR_BLOCK_IDS, LIBRARY_BLOCK_ID, RELATED_CONFIG, plainInline, type ReferenceEntry, type RelatedBlocks, type RelatedTunables } from '@aleph/shared'
import type { Ctx } from './context.js'
import { getBlockRows } from './result-rows.js'
import { isCalendarBlock } from './calendar-blocks.js'
import { extractInlineLinkTargets, renderInlineLinks } from './graph.js'
import { fieldAboveArm, fieldHolders, rowsAboveArm } from './node-places.js'
import { unlinkedAmong } from './unlinked-mentions.js'
import { completeRows } from './complete-rows.js'
import { buildAncestorPaths, pathParentId } from './ancestor-paths.js'
import { statement } from '../db/statements.js'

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

/**
 * Every block above any place of `blockId`, the anchors included: above a
 * row its parents, above a node that lives in a field its holders
 * (`node-places.ts`).
 */
export function ancestorsOf(ctx: Ctx, blockId: string): Set<string> {
  const rows = ctx.db
    .prepare(
      `WITH RECURSIVE start(id) AS (SELECT ?), up(id) AS (
         ${rowsAboveArm('start')}
         UNION ${fieldAboveArm('start')}
         UNION ${rowsAboveArm('up')}
         UNION ${fieldAboveArm('up')}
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
  // Siblings by the page's own places in the outline: the Library's filing
  // is Aleph's, and every node there stands beside every other.
  const siblings = db
    .prepare(
      `SELECT block_id FROM placements WHERE parent_id IN
         (SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL AND parent_id IS NOT ?)`,
    )
    .pluck()
    .all(blockId, LIBRARY_BLOCK_ID) as string[]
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
  for (const id of fieldHolders(db, blockId)) tied.add(id)
  return tied
}

/**
 * Whether the page lists `target` already, so Related would list it twice:
 * the block itself, or for a tagged item any row under it with no tagged
 * block between (a row Related would list as the item), under Mentioned
 * in, Appears as or Unlinked mentions. Read down from the item, so it
 * costs the item's own rows, however often the page is named.
 */
function listedThrough(
  ctx: Ctx,
  blockId: string,
  target: string,
  unlinked: ((ids: readonly string[]) => Set<string>) | null,
): boolean {
  const tagged = statement(ctx.db, 'SELECT 1 FROM block_tags WHERE block_id = ? LIMIT 1', { pluck: true }).get(target) !== undefined
  const rows = tagged
    ? (statement(
        ctx.db,
        `WITH RECURSIVE down(id) AS (
           SELECT ?
           UNION
           SELECT p.block_id FROM down JOIN placements p ON p.parent_id = down.id
            WHERE p.block_id ${live} AND NOT EXISTS (SELECT 1 FROM block_tags t WHERE t.block_id = p.block_id)
         ) SELECT id FROM down`,
        { pluck: true },
      ).all(target) as string[])
    : [target]
  const pointing = statement(
    ctx.db,
    `SELECT EXISTS (SELECT 1 FROM block_links WHERE source_id IN (SELECT value FROM json_each(@rows)) AND target = @page
                      AND kind = 'id' AND source_kind = 'block')
         OR EXISTS (SELECT 1 FROM block_property_values bpv JOIN block_properties bp ON bp.id = bpv.property_id
                      WHERE bp.block_id IN (SELECT value FROM json_each(@rows)) AND bpv.ref_block_id = @page)`,
    { pluck: true },
  ).get({ rows: JSON.stringify(rows), page: blockId }) as number
  return pointing === 1 || (unlinked !== null && unlinked(rows).size > 0)
}

/**
 * Whether the page's own text and its rows', the levels its vector takes,
 * reach `min` characters. Read in order and cut short at the first row that
 * takes the sum past it, so a page with substance reads a row or two.
 */
export function enoughQueryText(ctx: Ctx, blockId: string, levels: string[][], min: number): boolean {
  const contentOf = ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck()
  let total = 0
  for (const id of [blockId, ...levels.flat()]) {
    const content = contentOf.get(id) as string | undefined
    if (content === undefined || SOLE_FILE.test(content)) continue
    total += plainInline(renderInlineLinks(content)).trim().length
    if (total >= min) return true
  }
  return total >= min
}

/**
 * The nearest tagged block at or above `blockId`, read up the levels of its
 * places: the block itself when it carries a tag, else the first tagged
 * ancestor met walking up, or null with none. A row inside a tagged item is
 * listed as the item it belongs to.
 */
export function nearestTagged(ctx: Ctx, blockId: string): string | null {
  const tagged = statement(ctx.db, 'SELECT 1 FROM block_tags WHERE block_id = ? LIMIT 1', { pluck: true })
  const parents = statement(ctx.db, 'SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL', { pluck: true })
  const seen = new Set<string>([blockId])
  let frontier = [blockId]
  while (frontier.length > 0) {
    for (const id of frontier) if (tagged.get(id) !== undefined) return id
    const up: string[] = []
    for (const id of frontier) {
      for (const parent of parents.all(id) as string[]) {
        if (seen.has(parent)) continue
        seen.add(parent)
        up.push(parent)
      }
    }
    frontier = up
  }
  return null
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
  const status = await semantic.status().catch(() => {
    // why: a worker that can't be asked (no model, or it stopped) is not indexing.
    return null
  })
  const indexing = status !== null && (status.indexing || status.indexed < status.total)

  const levels = subtreeLevels(ctx, blockId, config.subtreeMaxDepth)
  // A page of a few words asks for nothing: its vector sits near everything.
  if (!enoughQueryText(ctx, blockId, levels, config.minQueryChars)) return { entries: [], indexing }

  const tied = tiedTo(ctx, blockId)
  const unlinked = unlinkedAmong(ctx, blockId)
  const through = new Map<string, boolean>()
  // The nearest are often the page's own rows, so the read reaches past
  // them: the candidates are the nearest that aren't tied, up to candidateK.
  const reach = Math.min(config.candidateK + tied.size, 5000)
  const hits = await semantic.related(blockId, levels, config.subtreeDecay, reach).catch(() => {
    // why: a worker that can't be asked (no model, or it stopped) finds nothing near in meaning.
    return []
  })
  const contentOf = ctx.db.prepare(`SELECT content FROM blocks WHERE id = ? AND id ${live}`).pluck()
  const candidates: Array<{ id: string; score: number }> = []
  const climbed = new Map<string, string>()
  const listed = new Set<string>()
  for (const hit of hits) {
    if (hit.score < config.minScore) continue
    // A row inside a tagged item stands for the item it belongs to, once
    // however many of its rows matched; the rules below run on the item.
    let target = climbed.get(hit.blockId)
    if (target === undefined) {
      target = nearestTagged(ctx, hit.blockId) ?? hit.blockId
      climbed.set(hit.blockId, target)
    }
    if (listed.has(target) || tied.has(target) || tied.has(hit.blockId)) continue
    let shown = through.get(target)
    if (shown === undefined) {
      shown = listedThrough(ctx, blockId, target, unlinked)
      through.set(target, shown)
    }
    if (shown) continue
    const content = contentOf.get(target) as string | undefined
    if (content === undefined || !suggestible(ctx, target, content, config)) continue
    listed.add(target)
    candidates.push({ id: target, score: hit.score })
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
