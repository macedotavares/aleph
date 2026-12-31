// The formula picker's nodes, pointing's fits and the picker's sums (FX3,
// docs/plans/fx3-picking-and-pointing.md 2.3 and 2.9). What fits the place
// under the caret is one rule, `fitAs` in `@aleph/shared`'s `fit.ts`, which
// the list and the click both read. The list draws on the pickers' search
// with a prefilter in its reads (`formula-fit-sql.ts`), the number rows
// under its first hits, and, for an `@` with nothing typed, the rows beside
// the formula, then every named formula in the workspace, its variables
// (backlog #1513). Every candidate comes with its value or its count of rows,
// read for all of them at once: no read runs per row.
//
// Tags join where a list is taken, after the nodes, named by what is typed
// (FX4, docs/plans/fx4-formulas-in-fields.md 2.15); a tag whose own block
// the nodes hold takes that block's row (backlog #1567).
//
// In a property's own formula a property is read on each node, `[@link]`
// (backlog #1556, `formula-own-fields.ts`): the list offers the properties of
// the tags that have it first, and a node found or pointed at that stands
// for a property, its row or one node's value of it, goes in as that
// property, by what its type yields.
//
// Where a function takes a node (FX6, docs/plans/fx6-nodes-and-lists.md D10:
// `REFS(`, `DESCENDANTS(`) every node fits by its link, a node with rows and
// a tag among them, by the same rule; where it takes a property's name
// (D11) none does, and nothing is read.
//
// Never offered: the formula itself, and every formula that reads it
// (the keeper's `dependentsOf`). A list the formula is a row of counts its
// rows without it, as its sum adds them (`rowsOf` in the evaluator leaves the
// formula out of every list it reads).

import { TAGS_BLOCK_ID } from '@aleph/org'
import {
  FORMULA_KIND,
  WordMatch,
  fitAs,
  rankByWords,
  searchWords,
  splitFormula,
  typedWords,
  wordMatchOf,
  type AncestorEntry,
  type FormulaCandidate,
  type FormulaFitAs,
  type FormulaFitNode,
  type FormulaPointFit,
  type FormulaPreview,
  type FormulaSlotShape,
  type KeptFormula,
} from '@aleph/shared'
import { sharedAmong, sharesAny } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import { buildAncestorPaths } from './ancestor-paths.js'
import { searchBlocks } from './block-search.js'
import { blockLabel } from './code-blocks.js'
import { cellKind } from './formula-cells.js'
import { settleCounts } from './kept-counts.js'
import { firstPlace, placesOf, readListNodes, type ListNode, type NodeRead } from './formula-world.js'
import { ownFieldCandidates, standingFields, titleFieldCandidates, titleFields, type OwnField } from './formula-own-fields.js'
import { tagsOf } from './result-rows.js'
import type { Ctx } from './context.js'

/** How many nodes the picker lists at most. */
const CANDIDATES = 20
/** The first hits taken as parents, the rows read under each, and the rows kept of each. */
const PARENTS = 10
const PARENT_ROWS = 200
const PARENT_KEEP = 5
/** The rows read beside the formula on each side, and those kept before, after, and beside its parent. */
const BESIDE_ROWS = 200
const BEFORE = 10
const AFTER = 5
const SIBLINGS = 5
/** The named formulas listed after the rows beside the formula, with nothing typed. */
const NAMED = 20

const SEARCH_KIND = 'search'

/** A node the picker may list, before its fit and value are read. */
interface Found {
  readonly id: string
  readonly content: string
  readonly kind: string | null
  readonly ancestors: AncestorEntry[]
  readonly tags?: string[]
  readonly near?: true
}

/** How many rows of each list the formula being edited is: a list counts its rows without them. */
type OwnRows = ReadonlyMap<string, number>

/** What the fit rule reads of a node read with its row. */
function fitOf(id: string, node: NodeRead, own: OwnRows): FormulaFitNode {
  return lessSelf(id, { cell: cellKind(node.cell), rows: node.rows, search: node.kind === SEARCH_KIND }, own)
}

/** A node's fit with its rows counted as a formula's list reads them: the formula being edited left out. */
function lessSelf(id: string, fit: FormulaFitNode, own: OwnRows): FormulaFitNode {
  const self = fit.search ? 0 : (own.get(id) ?? 0)
  return self === 0 ? fit : { ...fit, rows: Math.max(fit.rows - self, 0) }
}

/** The formula's first place and the path down to it (root first, the place's parent last); null with none. */
function home(ctx: Ctx, place: ReturnType<typeof firstPlace>) {
  if (place === null) return null
  return { place, path: buildAncestorPaths(ctx, [place.parent]).get(place.parent) ?? [] }
}

/**
 * The nodes that fit `slot` for the formula `self`, up to 20, each with its
 * value or its count: for a typed word or an `@` query, the picker's search
 * with the prefilter and the number rows under its first hits; for `@` with
 * nothing typed, the rows beside the formula.
 */
export function formulaCandidates(ctx: Ctx, self: string, query: string, slot: FormulaSlotShape, tagsAlone = false): FormulaCandidate[] {
  const keeper = ctx.formulas
  // Where a property's name is taken (FX6, D11) no node fits: nothing is read.
  if (keeper === undefined || slot.shape === 'field') return []
  // A `#` typed where a tag fits: the tags alone, every one with nothing typed (#1576).
  if (tagsAlone) return tagCandidates(ctx, query.trim(), slot, true)
  const places = placesOf(ctx.db, self)
  // A tag's text formula reads the row it builds alone (backlog #31, D2): no node or tag, its tag's fields you fill in.
  if (places.title !== null) return titleFieldCandidates(ctx, places.title, query, slot)
  const skip = new Set([self, ...keeper.dependentsOf(self)])
  const own = places.rows
  const at = home(ctx, places.first)
  const typed = query.trim()
  const read = typed === '' ? besideThenNamed(ctx, at, { slot, skip, own }) : byWords(ctx, typed, { slot, skip, own })
  const { found, fields } = fieldsAmong(ctx, places.column, read, { typed, slot })
  const fitting = fittingOf(ctx, keeper, found, own, slot)
  if (typed !== '') rank(fitting, typed, at === null ? null : [...at.path.map((e) => e.blockId), self])
  // With nothing typed both parts hold their own bounds: up to 20 rows beside the formula, then up to 20 named formulas.
  const listed = typed === '' ? fitting : fitting.slice(0, CANDIDATES)
  return [
    ...fields,
    ...withTags(
      withSharedNodes(
        ctx,
        listed.map((f) => f.candidate),
      ),
      tagCandidates(ctx, typed, slot),
    ),
  ]
}

/** `nodes`, each one a shared node holds with that node's id: one read, and none where nothing is shared. */
function withSharedNodes({ db }: Ctx, nodes: FormulaCandidate[]): FormulaCandidate[] {
  if (nodes.length === 0 || !sharesAny(db)) return nodes
  const shared = sharedAmong(
    db,
    nodes.map((c) => c.id),
  )
  return nodes.map((c) => {
    const sharedNode = shared.get(c.id)
    return sharedNode === undefined ? c : { ...c, sharedNode }
  })
}

/** Of the nodes found, each that fits `slot` as the keeper reads it, the formula's own rows left out of its count, with its candidate. */
function fittingOf(
  ctx: Ctx,
  keeper: NonNullable<Ctx['formulas']>,
  found: readonly Found[],
  own: ReadonlyMap<string, number>,
  slot: FormulaSlotShape,
): Array<{ found: Found; candidate: FormulaCandidate }> {
  const nodes = keeper.cellsOf(
    ctx,
    found.map((f) => f.id),
  )
  const untagged = found.filter((f) => f.tags === undefined).map((f) => f.id)
  const tags = untagged.length === 0 ? new Map<string, string[]>() : tagsOf(ctx.db, untagged)
  const fitting: Array<{ found: Found; candidate: FormulaCandidate }> = []
  for (const f of found) {
    const read = nodes.get(f.id) ?? null
    const node = read === null ? null : { ...read, fit: lessSelf(f.id, read.fit, own) }
    const as = node === null ? null : fitAs(node.fit, slot)
    if (node === null || as === null) continue
    fitting.push({ found: f, candidate: candidateOf(ctx, { ...f, tags: f.tags ?? tags.get(f.id) ?? [] }, node, as, slot) })
  }
  return fitting
}

/**
 * The nodes, then the tags: a tag whose own block the nodes hold takes that
 * block's row, where the ranking put it, since a link to the block stands for
 * the tag's nodes, which the tag's row counts (backlog #1567). The block's row
 * would count the block's own rows.
 */
function withTags(nodes: FormulaCandidate[], tags: FormulaCandidate[]): FormulaCandidate[] {
  if (tags.length === 0) return nodes
  const byId = new Map(tags.map((t) => [t.id, t]))
  const placed = new Set(nodes.map((n) => n.id))
  return [...nodes.map((n) => byId.get(n.id) ?? n), ...tags.filter((t) => !placed.has(t.id))]
}

/**
 * In a property's own formula (`column`), the nodes found that stand for a
 * property leave the nodes, and the properties go first, as `[@…]` (backlog
 * #1556); anywhere else the nodes are as found.
 */
function fieldsAmong(
  ctx: Ctx,
  column: string | null,
  read: Found[],
  { typed, slot }: { typed: string; slot: FormulaSlotShape },
): { found: Found[]; fields: FormulaCandidate[] } {
  if (column === null) return { found: read, fields: [] }
  const standing = standingFields(
    ctx,
    read.map((f) => f.id),
  )
  return { found: read.filter((f) => !standing.has(f.id)), fields: ownFieldCandidates(ctx, column, typed, slot, standing) }
}

/** The live tags under the Tags anchor, with how many nodes carry each. */
const TAGS =
  'SELECT b.id, b.content, COALESCE((SELECT count FROM tag_carriers WHERE tag = b.content), 0) FROM placements p JOIN blocks b ON b.id = p.block_id ' +
  `WHERE p.parent_id = '${TAGS_BLOCK_ID}' AND b.content != '' AND b.id NOT IN (SELECT block_id FROM trash)`

/**
 * The tags named by what is typed, where a list is taken (FX4 2.13, 2.15),
 * up to 20 with their counts: a link to a tag stands for the nodes that
 * carry it. The block search leaves tags out, so they are read here, in one
 * statement after the counts settle, and matched by name as a tag picker
 * matches them. None for nothing typed, unless `all`: then the tags most
 * carried first.
 */
function tagCandidates(ctx: Ctx, typed: string, slot: FormulaSlotShape, all = false): FormulaCandidate[] {
  if ((typed === '' && !all) || fitAs(TAG_FIT, slot) === null) return []
  // A read of the counts settles them first, as every reader does.
  settleCounts(ctx.db)
  const tags = statement(ctx.db, TAGS, { raw: true }).all() as Array<[string, string, number]>
  const ranked = typed === '' ? [...tags].sort((a, b) => b[2] - a[2]) : rankByWords(tags, typed, ([, name]) => name.replace(/_/g, ' '), 0).map((r) => r.item)
  return ranked.slice(0, CANDIDATES).map(([id, name, rows]): FormulaCandidate => ({ id, label: name, as: 'link', ancestors: [], tags: [], rows, tag: true }))
}

/** A tag as the fit rule reads it: where a list is taken, carriers or none. */
const TAG_FIT: FormulaFitNode = { cell: 'text', rows: 0, search: false, tag: true }

/** A candidate as the picker lists it: its value where it is taken as a value, its count where as a list. */
function candidateOf(
  ctx: Ctx,
  f: Found & { tags: string[] },
  node: { fit: FormulaFitNode; value: KeptFormula },
  as: FormulaFitAs,
  slot: FormulaSlotShape,
): FormulaCandidate {
  const asList = as === 'sum' || slot.shape === 'list' || (slot.shape === 'either' && (node.fit.cell === 'text' || node.fit.cell === 'empty'))
  const rows = node.fit.search ? (ctx.formulas?.keptLength(f.id) ?? ctx.searches?.heldCount(f.id) ?? null) : node.fit.rows
  const base = { id: f.id, label: blockLabel(f.content, f.kind), as, ancestors: f.ancestors, tags: f.tags }
  const shown = asList ? (rows === null ? base : { ...base, rows }) : { ...base, value: node.value }
  return f.near === true ? { ...shown, near: true } : shown
}

/**
 * The picker's search for what is typed, with the prefilter, and the number
 * rows under its first ten hits: up to 200 rows read of each, the first five
 * that fit kept (a number row's own text is digits, so a word finds it by
 * its parent's).
 */
/** What the reads of the candidates share: the place, the nodes never offered, the formula's own rows. */
interface Reading {
  readonly slot: FormulaSlotShape
  readonly skip: ReadonlySet<string>
  readonly own: OwnRows
}

function byWords(ctx: Ctx, query: string, { slot, skip, own }: Reading): Found[] {
  const hits = searchBlocks(ctx, query, slot).filter((h) => !skip.has(h.block.id))
  const out: Found[] = hits.map((h) => ({
    id: h.block.id,
    content: h.block.content,
    kind: h.block.kind ?? null,
    ancestors: h.ancestors ?? [],
    tags: h.tags ?? [],
    ...(h.near === undefined ? {} : { near: true as const }),
  }))
  if (slot.shape === 'list') return out
  const listed = new Set(out.map((f) => f.id))
  for (const parent of out.filter((f) => f.near !== true).slice(0, PARENTS)) {
    let kept = 0
    for (const row of readListNodes(ctx.db, parent.id, decimalMark(ctx), PARENT_ROWS)) {
      if (kept === PARENT_KEEP) break
      if (skip.has(row.id) || listed.has(row.id) || fitAs(fitOf(row.id, row.node, own), slot) === null) continue
      listed.add(row.id)
      kept++
      out.push(foundOf(row, [...parent.ancestors, { blockId: parent.id, content: parent.content }]))
    }
  }
  return out
}

function foundOf(row: ListNode, ancestors: AncestorEntry[]): Found {
  return { id: row.id, content: row.content, kind: row.node.kind, ancestors }
}

/** The workspace's decimal mark, as the keeper reads numbers. */
function decimalMark(ctx: Ctx): '.' | ',' {
  return ctx.formulas?.decimalMark() ?? '.'
}

/**
 * The live named formulas with a place of their own, last changed first: an
 * index read on `kind` (`idx_blocks_kind`) over the formula rows alone, the
 * workspace's other rows never read. A text that starts with `=` has no name;
 * `splitFormula` confirms the rest.
 */
const NAMED_FORMULAS =
  `SELECT id, content FROM blocks WHERE kind = '${FORMULA_KIND}' AND content NOT GLOB '=*' ` +
  'AND EXISTS (SELECT 1 FROM placements WHERE block_id = blocks.id) AND id NOT IN (SELECT block_id FROM trash) ' +
  'ORDER BY updated_at DESC, rowid DESC LIMIT ?'

/**
 * For `@` with nothing typed: the rows beside the formula, then the
 * workspace's named formulas, its variables, up to 20 not listed already,
 * last changed first, each with its path (backlog #1513). One statement names
 * them, and their paths take a statement a level of the tree, at any size.
 */
function besideThenNamed(ctx: Ctx, at: ReturnType<typeof home>, reading: Reading): Found[] {
  const rows = beside(ctx, at, reading)
  const listed = new Set([...reading.skip, ...rows.map((f) => f.id)])
  const read = statement(ctx.db, NAMED_FORMULAS, { raw: true }).all(NAMED + listed.size) as Array<[string, string]>
  const named = read.filter(([id, content]) => !listed.has(id) && splitFormula(content)?.name != null).slice(0, NAMED)
  const paths = buildAncestorPaths(
    ctx,
    named.map(([id]) => id),
  )
  return [...rows, ...named.map(([id, content]) => ({ id, content, kind: FORMULA_KIND, ancestors: (paths.get(id) ?? []).slice(0, -1) }))]
}

/**
 * The rows nearest the formula that fit, for `@` with nothing typed: of its
 * first place's parent, up to 200 rows read on each side and the nearest 10
 * before it and 5 after that fit; then the parent's own rows beside it, the
 * nearest 5, the Calendar's years, months and days left out (a formula in a
 * day lists that day's rows and stops, never the days beside it: backlog
 * #1510). Nearest first, a row before ahead of one after at the same
 * distance.
 */
function beside(ctx: Ctx, at: ReturnType<typeof home>, { slot, skip, own }: Reading): Found[] {
  if (at === null) return []
  const mark = decimalMark(ctx)
  const near = (
    parent: string,
    from: { position: string; rowid: number; calendar?: false },
    before: number,
    after: number,
    ancestors: AncestorEntry[],
  ): Found[] => {
    const side = (back: boolean, keep: number) => {
      const rows: ListNode[] = []
      for (const row of readListNodes(ctx.db, parent, mark, BESIDE_ROWS, { ...from, back })) {
        if (rows.length === keep) break
        if (!skip.has(row.id) && fitAs(fitOf(row.id, row.node, own), slot) !== null) rows.push(row)
      }
      return rows
    }
    const ahead = side(true, before)
    const behind = side(false, after)
    const out: Found[] = []
    for (let i = 0; i < Math.max(ahead.length, behind.length); i++) {
      for (const row of [ahead[i], behind[i]]) if (row !== undefined) out.push(foundOf(row, ancestors))
    }
    return out
  }
  const rows = near(at.place.parent, at.place, BEFORE, AFTER, at.path)
  const up = firstPlace(ctx.db, at.place.parent)
  const siblings =
    up === null ? [] : near(up.parent, { ...up, calendar: false }, SIBLINGS, SIBLINGS, at.path.slice(0, -1)).filter((f) => f.id !== at.place.parent)
  return [...rows, ...siblings.slice(0, SIBLINGS)]
}

/**
 * The picker's order (FX3 2.3): a node named what was typed first, then the
 * nearest to the formula in the tree, then the search's own order; the
 * rows found as what the word may have meant after the rest. Tree distance
 * is the steps from each up to the nearest ancestor it shares with the
 * formula, plus the formula's steps up to it; with none shared, last.
 */
function rank(fitting: Array<{ found: Found; candidate: FormulaCandidate }>, query: string, chain: readonly string[] | null): void {
  const typed = typedWords(query)
  const key = new Map(
    fitting.map((f, order) => {
      const exact = wordMatchOf(searchWords(f.candidate.label), typed) === WordMatch.Exactly
      return [f, { near: f.found.near === true, exact, distance: distanceOf([...f.found.ancestors.map((a) => a.blockId), f.found.id], chain), order }] as const
    }),
  )
  fitting.sort((a, b) => {
    const x = key.get(a)
    const y = key.get(b)
    if (x === undefined || y === undefined) return 0
    return Number(x.near) - Number(y.near) || Number(y.exact) - Number(x.exact) || x.distance - y.distance || x.order - y.order
  })
}

/** The steps between two chains of ids (root first) through the deepest id they share; Infinity with none. */
function distanceOf(node: readonly string[], chain: readonly string[] | null): number {
  if (chain === null) return Infinity
  let shared = 0
  while (shared < node.length && shared < chain.length && node[shared] === chain[shared]) shared++
  return shared === 0 ? Infinity : node.length - shared + (chain.length - shared)
}

/**
 * How each of `ids` fits `slot` for the formula `self` (pointing, FX3 2.9),
 * by the rule the picker's list reads: two statements for them all, three in
 * a property's own formula, where a node standing for a property fits as it
 * (backlog #1556). A node that doesn't fit, the formula, a formula reading
 * it, and the property whose formula it is are left out.
 */
export function formulaFits(ctx: Ctx, self: string, slot: FormulaSlotShape, ids: readonly string[]): Record<string, FormulaPointFit> {
  const keeper = ctx.formulas
  if (keeper === undefined || slot.shape === 'field') return {}
  const { rows: own, column, title } = placesOf(ctx.db, self)
  if (title !== null) return titleFits(ctx, title, slot, ids)
  const skip = new Set([self, ...keeper.dependentsOf(self)])
  const out: Record<string, FormulaPointFit> = {}
  const standing = column === null ? new Map<string, OwnField>() : standingFields(ctx, ids)
  for (const [id, field] of standing) {
    if (field.id !== column && fitAs(field.fit, slot) !== null) out[id] = { as: 'field', id: field.id, name: field.name }
  }
  for (const [id, node] of keeper.cellsOf(
    ctx,
    ids.filter((id) => !skip.has(id) && !standing.has(id)),
    { values: false },
  )) {
    const as = node === null ? null : fitAs(lessSelf(id, node.fit, own), slot)
    if (as === 'link' || as === 'sum') out[id] = { as }
  }
  return out
}

/** In a tag's text formula (backlog #31, D2), a node fits only as one of the tag's fields you fill in, which it stands for. */
function titleFits(ctx: Ctx, tag: string, slot: FormulaSlotShape, ids: readonly string[]): Record<string, FormulaPointFit> {
  const fields = new Set(titleFields(ctx, tag).map((f) => f.id))
  const out: Record<string, FormulaPointFit> = {}
  for (const [id, field] of standingFields(ctx, ids))
    if (fields.has(field.id) && fitAs(field.fit, slot) !== null) out[id] = { as: 'field', id: field.id, name: field.name }
  return out
}

/**
 * A formula body worked out as `self`'s, kept nowhere: the sum the highlighted
 * candidate shows (FX3 2.3). `inline`: the body of a formula in `self`'s text
 * (FX5 2.16), the result an open one shows; nothing reads it, so a read of a
 * formula that reads `self` is no cycle.
 */
export async function formulaPreview(ctx: Ctx, self: string, body: string, inline = false): Promise<FormulaPreview> {
  return (await ctx.formulas?.preview(ctx, self, body, inline)) ?? { pending: true }
}
