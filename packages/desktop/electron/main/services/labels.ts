// How a link's label follows its target (docs/plans/other-names.md).
//
// A mention is `[[id:X][label]]` and a value carries its label on its drawer
// line, as a trail's `:FROM:` and `:TO:` do (TQ3). Nothing records whether a
// label follows the node: a label equal to the node's main name follows
// renames of it, a label equal to one of its other names follows edits of
// that name, and any other is the user's own. A value's label that follows
// the main name is stored empty and read from the node (EA15b part 2,
// `value-labels.ts`), so a rename rewrites the mentions and trails alone.
//
// A rename relabels once, when the edit ends. The editor saves every 300 ms
// while you type, and relabelling at each save walked the rename through
// every state the typing passed: "marta" to "Marta Pereira" passes through
// "Marta", and a mention labelled "Marta" by hand, or an other name "Marta",
// followed from there on. So a typing save defers the labels
// (`deferLabels`), and `settleLabels` relabels from the text the block had
// before the first deferred save to the text it has now. Another write of the
// text before that end (Enter's split) relabels at once from that text too,
// and its undo leaves the labels waiting again (`typedFrom`).
//
// Another member's typing waits the same way (#2421). The projection writes a
// shared row at each pause of theirs (`sharing/projection.ts`), so its writes
// defer the person's own labels (`ownLabelsWait`), in scope `own`, which the
// deferral carries to its settle; the projection settles them once the row's
// text rests. A write of the text by another path before then relabels the
// person's own rows up to the text the projection wrote, and its own relabel
// goes on from there (`takeDeferredLabels`).
//
// A wait outlives a crash (#2427): the index keeps each in `labels_waiting`,
// written in the transaction of the write that sets, changes or clears it, so
// every reader of the labels (the workspace's document, the files' writer,
// the change sets) sees it from the first read after an open, and reads a
// label that waits as following. A typing's wait the run before left settles
// as the session opens (`settleLeftTyping`), and the projection's at its
// start. A typed rename writes the table twice: its first save sets the wait,
// and its end clears it.

import type { Database } from 'better-sqlite3'
import { PRIVATE_NODE_LABEL, formatOrgLink, present, type RelabelReceipt, now as clockNow } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { blockLabel, notCode } from './code-blocks.js'
import { type Ctx } from './context.js'
import { namesColumn, readNames } from './names.js'
import { labelFollows, shownLabel } from './value-labels.js'

/** One label's change: a block's text, or a value's label, before and after. */
interface Change {
  id: string
  before: string
  after: string
}

/**
 * Whose values and trails a relabel writes, and whether the node's other
 * names follow. `own`: the person's own alone, none of a shared node's rows
 * (`shared_blocks`), which are its members' text and travel through its
 * document, and none of the node's names, for a rename that reached this
 * computer from that document (`sharing/projection.ts`). A mention follows in
 * every row in both: inside a shared node's row the document holds it as a
 * pill, the node's id alone, which each member's Aleph labels from its own
 * index (`@aleph/shared`'s `shared-text.ts`, D4), so its label is this
 * computer's reading of the name and no member's text (#2420).
 */
type RelabelScope = 'all' | 'own'

/** The condition that keeps a relabel to the person's own rows: `column` names a row outside every shared node. */
const holders = (scope: RelabelScope, column: string): string => (scope === 'own' ? ` AND ${column} NOT IN (SELECT block_id FROM shared_blocks)` : '')

/**
 * Every `[[id:<id>][from]]` in another block's text, as `[[id:<id>][to]]`.
 * A link with any other label is left alone: the match misses it. Returns
 * each text it changed. The rows keep their edit time: the rename edited
 * the node alone, and the document keeps a label that follows as the link
 * alone, so a rename is one change between devices (EA13, question 9). A
 * shared node's row follows too: its document keeps the mention as a pill by
 * id, so the new label sends no edit to its room (#2420).
 */
export function rewriteMentionLabels(db: Database, id: string, from: string, to: string): Change[] {
  if (from === '' || from === to) return []
  const oldPattern = formatOrgLink(id, from)
  const newPattern = formatOrgLink(id, to)
  // The links table narrows to the blocks linking to it (EA5); the
  // `includes` below to the ones holding the label.
  const candidates = statement(
    db,
    `SELECT b.id, b.content FROM block_links l JOIN blocks b ON b.id = l.source_id
      WHERE l.target = ? AND l.kind = 'id' AND l.source_kind = 'block'
        AND b.id NOT IN (SELECT block_id FROM trash)
        AND ${notCode('b')}
        AND b.id != ?`,
  ).all(id, id) as Array<{ id: string; content: string }>
  const update = statement(db, 'UPDATE blocks SET content = ? WHERE id = ?')
  const touched: Change[] = []
  for (const candidate of candidates) {
    if (!candidate.content.includes(oldPattern)) continue
    const updated = candidate.content.split(oldPattern).join(newPattern)
    update.run(updated, candidate.id)
    touched.push({ id: candidate.id, before: candidate.content, after: updated })
  }
  return touched
}

/**
 * The person's own mentions of a node that was someone else's alone, given
 * its name as it arrives (backlog #2436): a link that reads "private node",
 * and one with no words, which another of their computers holds until the node
 * reaches it. The window leaves a label that isn't the node's name alone, so
 * nothing later would name them. A row in the Trash takes it too, for its
 * Restore. A shared node's rows are its document's, which labels them itself.
 */
export function nameArrived(db: Database, id: string): void {
  const held = statement(
    db,
    `SELECT DISTINCT b.id, b.content FROM block_links l JOIN blocks b ON b.id = l.source_id
      WHERE l.target = ? AND l.kind = 'id' AND l.source_kind = 'block' AND ${notCode('b')}${holders('own', 'b.id')}`,
  ).all(id) as Array<{ id: string; content: string }>
  if (held.length === 0) return
  const node = statement(db, 'SELECT content, kind FROM blocks WHERE id = ?').get(id) as NamedText
  const named = formatOrgLink(id, blockLabel(node.content, node.kind))
  const update = statement(db, 'UPDATE blocks SET content = ? WHERE id = ?')
  for (const { id: row, content } of held) {
    const text = content.split(formatOrgLink(id, PRIVATE_NODE_LABEL)).join(named).split(`[[id:${id}]]`).join(named)
    if (text !== content) update.run(text, row)
  }
}

/**
 * The values pointing at `id` labelled `from` take `to`: a label equal to
 * one of the node's other names follows edits of that name (`setOtherNames`).
 * A label that follows the main name is stored empty and read from the node
 * (EA15b part 2), so a rename writes none. Returns each label it changed.
 */
export function rewriteValueLabels(db: Database, id: string, from: string, to: string, now: number): Change[] {
  if (from === '' || from === to) return []
  const which = 'WHERE ref_block_id = ? AND value = ?'
  const rows = statement(db, `SELECT id, value FROM block_property_values ${which}`).all(id, from) as Array<{
    id: string
    value: string
  }>
  if (rows.length === 0) return []
  statement(db, `UPDATE block_property_values SET value = ?, updated_at = ? ${which}`).run(to, now, id, from)
  return rows.map((r) => ({ id: r.id, before: r.value, after: to }))
}

/**
 * The labels of your own on values pointing at `id` that its new text names
 * exactly: they follow it from here on, stored empty, as a load of the files
 * stores them (EA15b part 2, migration v40). At the edit's end alone, so the
 * names a typing passes through take none. Returns each label it emptied.
 */
export function followRenamedLabels(db: Database, id: string, toContent: string, kind: string | null, now: number): Change[] {
  return followLabels(db, id, { content: toContent, kind }, now, 'all')
}

/** `followRenamedLabels` on the holders `scope` names. */
function followLabels(db: Database, id: string, to: NamedText, now: number, scope: RelabelScope): Change[] {
  const rows = statement(
    db,
    "SELECT v.id, v.value FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.ref_block_id = ? AND v.value != '' " +
      "AND NOT EXISTS (SELECT 1 FROM property_definitions pd WHERE pd.id = bp.property_id AND pd.type = 'date')" +
      holders(scope, 'bp.block_id'),
  ).all(id) as Array<{
    id: string
    value: string
  }>
  const empty = statement(db, "UPDATE block_property_values SET value = '', updated_at = ? WHERE id = ?")
  const touched: Change[] = []
  for (const r of rows) {
    if (!labelFollows(r.value, to.content, to.kind)) continue
    empty.run(now, r.id)
    touched.push({ id: r.id, before: r.value, after: '' })
  }
  return touched
}

/** A trail's end, `:FROM:` or `:TO:`, whose label changed. */
interface TrailChange {
  id: string
  end: 'from' | 'to'
  before: string
  after: string
}

/**
 * The trails whose question names `id` labelled `from` take `to`, as a
 * mention's label does (TQ3, docs/plans/trail-queries.md). Returns each end
 * it changed.
 */
export function rewriteTrailLabels(db: Database, id: string, from: string, to: string, now: number): TrailChange[] {
  return trailLabels(db, id, { from, to }, now, 'all')
}

/** `rewriteTrailLabels` in the trails `scope` names. */
function trailLabels(db: Database, id: string, { from, to }: { from: string; to: string }, now: number, scope: RelabelScope): TrailChange[] {
  if (from === '' || from === to) return []
  const touched: TrailChange[] = []
  for (const end of ['from', 'to'] as const) {
    const which = `WHERE ${end}_id = ? AND ${end}_label = ?${holders(scope, 'block_id')}`
    const rows = statement(db, `SELECT block_id FROM block_trails ${which}`, { pluck: true }).all(id, from) as string[]
    if (rows.length === 0) continue
    statement(db, `UPDATE block_trails SET ${end}_label = ?, updated_at = ? ${which}`).run(to, now, id, from)
    for (const trail of rows) touched.push({ id: trail, end, before: from, after: to })
  }
  return touched
}

/** A block's text and its kind, which its name is read from together (`blockLabel`). */
export interface NamedText {
  content: string
  kind: string | null
}

/**
 * The block's main name went from `from`'s to `to`'s, each read under its
 * own kind, so a change of kind relabels as a change of text does (backlog
 * #1730): the labels that followed it follow. A mention's and a trail end's
 * are rewritten, in the rows that hold them. A value's is stored empty and
 * read from the node (EA15b part 2, E22), so a rename writes none of them; a
 * label of your own that the new name equals follows from here on. Another
 * name the main name now equals is dropped, and its labels follow the main
 * name from here on. Returns what changed, for undo to put back
 * (`restoreLabels`), or null when nothing did.
 */
export function relabelRename(db: Database, id: string, from: NamedText, to: NamedText, now: number): RelabelReceipt | null {
  return relabel(db, id, { from, to }, now, 'all')
}

/**
 * A rename that reached this computer from a shared node's document
 * (`sharing/projection.ts`, #2281): `relabelRename` with the values and
 * trails of the person's own rows alone, the node's names left as they are.
 * The node and the rows of shared nodes are the members' text, and travel
 * through their documents; a mention in any row follows, as it does in
 * `relabelRename`, since a shared row's document labels it on each computer (#2420).
 */
export function relabelOwnRows(db: Database, id: string, from: NamedText, to: NamedText, now: number): RelabelReceipt | null {
  return relabel(db, id, { from, to }, now, 'own')
}

/** The relabel `relabelRename` and `relabelOwnRows` make: mentions in every row, values and trails in the rows `scope` names; the node's other names follow in scope `all` alone. */
function relabel(db: Database, id: string, { from, to }: { from: NamedText; to: NamedText }, now: number, scope: RelabelScope): RelabelReceipt | null {
  if (from.content === to.content && from.kind === to.kind) return null
  const values = followLabels(db, id, to, now, scope)
  // A rewrite from an empty name changes nothing.
  const old = from.content !== '' ? blockLabel(from.content, from.kind) : ''
  const main = blockLabel(to.content, to.kind)
  const texts = rewriteMentionLabels(db, id, old, main)
  const trails = trailLabels(db, id, { from: old, to: main }, now, scope)
  const namesChange = scope === 'all' ? followMainName(db, id, old, main) : null
  if (texts.length === 0 && values.length === 0 && trails.length === 0 && namesChange === null) return null
  return { blockId: id, content: to.content, texts, values, trails, names: namesChange }
}

/**
 * The node's other names after its main name went from `old` to `main`: one
 * the main name now equals is dropped, and a place keeps the name it had.
 * What changed, or null.
 */
function followMainName(db: Database, id: string, old: string, main: string): RelabelReceipt['names'] {
  const row = statement(db, 'SELECT aliases, geo FROM blocks WHERE id = ?').get(id) as { aliases: string | null; geo: string | null } | undefined
  const column = row?.aliases ?? null
  const names = readNames(column)
  // A place renamed keeps the name it had among its other names
  // (docs/plans/own-tags-and-fields.md): the lookup that named it Porto
  // finds your Oporto by it, and a search for Porto too.
  const keepOld = row?.geo != null && old !== '' && old !== main && !names.includes(old)
  if (!names.includes(main) && !keepOld) return null
  const after = namesColumn([...names.filter((n) => n !== main), ...(keepOld ? [old] : [])])
  statement(db, 'UPDATE blocks SET aliases = ? WHERE id = ?').run(after, id)
  return { before: column, after }
}

/**
 * The labels that follow the block's name, from the name `from` gave it (a
 * text and a kind it had) to the one its row gives it now (`relabelRename`):
 * the rule a kind change follows its labels by (`followKindLabels`), and the
 * merge's upkeep after it puts a text on one line (`merge-upkeep.ts`,
 * backlog #1923). What changed, or null.
 */
export function relabelSince(db: Database, id: string, from: NamedText, now: number): RelabelReceipt | null {
  const to = statement(db, 'SELECT content, kind FROM blocks WHERE id = ?').get(id) as NamedText | undefined
  return to === undefined ? null : relabelRename(db, id, from, to, now)
}

/**
 * Put back what a rename's relabel changed, as it was: a text or a label
 * changed since is left as it is now. A write that took the labels from a
 * typing still on (`typedFrom`) gives them back to it: they wait again, from
 * the name before the typing, and follow the text at the edit's end (backlog #1854).
 */
export function restoreLabels(ctx: Ctx, receipt: RelabelReceipt): void {
  const { db } = ctx
  const now = clockNow()
  db.transaction(() => {
    const text = statement(db, 'UPDATE blocks SET content = ? WHERE id = ? AND content = ?')
    for (const t of receipt.texts) text.run(t.before, t.id, t.after)
    const value = statement(db, 'UPDATE block_property_values SET value = ?, updated_at = ? WHERE id = ? AND value = ?')
    for (const v of receipt.values) value.run(v.before, now, v.id, v.after)
    for (const t of receipt.trails) {
      statement(db, `UPDATE block_trails SET ${t.end}_label = ?, updated_at = ? WHERE block_id = ? AND ${t.end}_label = ?`).run(t.before, now, t.id, t.after)
    }
    if (receipt.names !== null) {
      statement(db, 'UPDATE blocks SET aliases = ? WHERE id = ? AND aliases IS ?').run(receipt.names.before, receipt.blockId, receipt.names.after)
    }
    if (receipt.typedFrom !== undefined) setWait(db, receipt.blockId, { from: receipt.typedFrom, scope: 'all' })
  })()
  ctx.requestOrgSync()
}

// --- what the last relabel changed, for the step that made it ---------------

/** Per open index: block id -> what the last write of its text relabelled. */
const receipts = new WeakMap<Database, Map<string, RelabelReceipt | null>>()

/**
 * What a write of `id`'s text relabelled, null for nothing; undefined forgets
 * it. One that took the labels from a typing still on carries the name they
 * read (`typedFrom`), for its undo to give back, when anything names the
 * node: with nothing relabelled too, the text split back to that name.
 */
export function keepRelabelReceipt(db: Database, id: string, relabelled: RelabelReceipt | null | undefined): void {
  // A wait the write took and no typing save set again leaves the table with the write (#2427).
  clearLifted(db, id)
  const typedFrom = usedUp.get(db)?.get(id)
  usedUp.get(db)?.delete(id)
  let receipt = relabelled
  if (receipt !== undefined && typedFrom !== undefined && isNamed(db, id)) {
    const content = statement(db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true }).get(id) as string
    receipt = { ...(receipt ?? { blockId: id, content, texts: [], values: [], trails: [], names: null }), typedFrom }
  }
  let map = receipts.get(db)
  if (map === undefined) {
    map = new Map()
    receipts.set(db, map)
  }
  if (receipt === undefined) map.delete(id)
  else map.set(id, receipt)
}

/** Whether a mention, a value or a trail's end names `id`: only then does a label follow it. */
function isNamed(db: Database, id: string): boolean {
  const named = 'SELECT EXISTS (SELECT 1 FROM block_links WHERE target = @id) OR EXISTS (SELECT 1 FROM block_property_values WHERE ref_block_id = @id)'
  return statement(db, `${named} OR EXISTS (SELECT 1 FROM block_trails WHERE from_id = @id OR to_id = @id)`, { pluck: true }).get({ id }) === 1
}

/** What the last write of `id`'s text relabelled, taken once. */
export function takeRelabelReceipt(db: Database, id: string): RelabelReceipt | null {
  const map = receipts.get(db)
  const receipt = map?.get(id) ?? null
  map?.delete(id)
  return receipt
}

// --- labels that wait for the edit's end -----------------------------------

/**
 * Labels that wait: the text before the first deferred save, and whose rows
 * their settle relabels. A wait of scope `own` is the projection's, and keeps
 * the text its last write left (`upTo`).
 */
interface Deferral {
  from: string
  scope: RelabelScope
  upTo?: string
}

/**
 * An open index's waits (#2427). `labels_waiting` (migration v82) holds each,
 * written in the transaction of the write that sets, changes or clears it, so
 * a wait outlives a crash, a reload and a rebuild, and every reader of the
 * labels sees it from the first read after an open. `map` is the table as
 * this connection read it at its first use and wrote it since. `lifted` holds
 * the waits a write took (`takeDeferredLabels`) that the table still holds:
 * a typing save sets the same wait again with no write, and the write's
 * receipt clears what it didn't (`keepRelabelReceipt`). A read-only
 * connection (the save job's) writes no table: its waits live in memory.
 */
interface Waits {
  map: Map<string, Deferral>
  lifted: Map<string, Deferral>
  stored: boolean
}

/** A row of `labels_waiting`, as the table holds it. */
export interface WaitRow {
  id: string
  from_text: string
  scope: RelabelScope
  up_to: string | null
}

const waitsByIndex = new WeakMap<Database, Waits>()

/** Per open index: block id -> the text a write took from its typing's labels, until its receipt carries it (`keepRelabelReceipt`). */
const usedUp = new WeakMap<Database, Map<string, string>>()

/** The rows of `labels_waiting`, none from an index made before it. */
export function readWaits(db: Database): WaitRow[] {
  const has = statement(db, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'labels_waiting'", { pluck: true }).get() !== undefined
  return has ? (statement(db, 'SELECT id, from_text, scope, up_to FROM labels_waiting').all() as WaitRow[]) : []
}

/** `rows` written into `labels_waiting` in place of what it holds, as a rebuild carries them (`local-state.ts`): the connection reads the table again. */
export function keepWaits(db: Database, rows: readonly WaitRow[]): void {
  statement(db, 'DELETE FROM labels_waiting').run()
  const add = statement(db, 'INSERT INTO labels_waiting (id, from_text, scope, up_to) VALUES (?, ?, ?, ?)')
  for (const r of rows) add.run(r.id, r.from_text, r.scope, r.up_to)
  waitsByIndex.delete(db)
}

function waitsOf(db: Database): Waits {
  let waits = waitsByIndex.get(db)
  if (waits === undefined) {
    const rows = readWaits(db)
    const stored =
      !db.readonly && statement(db, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'labels_waiting'", { pluck: true }).get() !== undefined
    const map = new Map<string, Deferral>()
    for (const r of rows) map.set(r.id, r.up_to === null ? { from: r.from_text, scope: r.scope } : { from: r.from_text, scope: r.scope, upTo: r.up_to })
    waits = { map, lifted: new Map(), stored }
    waitsByIndex.set(db, waits)
  }
  return waits
}

const deferredOf = (db: Database): Map<string, Deferral> => waitsOf(db).map

/** `id`'s labels wait as `wait` says, in memory and in the table. */
function setWait(db: Database, id: string, wait: Deferral): void {
  const waits = waitsOf(db)
  waits.map.set(id, wait)
  waits.lifted.delete(id)
  if (waits.stored)
    statement(db, 'INSERT OR REPLACE INTO labels_waiting (id, from_text, scope, up_to) VALUES (?, ?, ?, ?)').run(id, wait.from, wait.scope, wait.upTo ?? null)
}

/** The table's row of a wait that left memory. */
function dropStored(db: Database, waits: Waits, id: string): void {
  if (waits.stored) statement(db, 'DELETE FROM labels_waiting WHERE id = ?').run(id)
}

/** A wait a write took and nothing set again: it leaves the table. */
function clearLifted(db: Database, id: string): void {
  const waits = waitsByIndex.get(db)
  if (waits?.lifted.delete(id) !== true) return
  dropStored(db, waits, id)
}

/** A typing save: the labels wait, from the text the block had before the first. */
export function deferLabels(db: Database, id: string, fromContent: string): void {
  const waits = waitsOf(db)
  if (!waits.map.has(id)) {
    const was = waits.lifted.get(id)
    // The wait this save's write took, set again as it was: the table holds it already.
    if (was?.scope === 'all' && was.from === fromContent) {
      waits.lifted.delete(id)
      waits.map.set(id, was)
    } else setWait(db, id, { from: fromContent, scope: 'all' })
  }
  usedUp.get(db)?.delete(id)
}

/**
 * The projection's write of a shared row's text, `write`, which returns the
 * text it left (#2421): the person's own labels wait, from the text before
 * the first such write, `from` when none waits. The wait is lifted around the
 * write, so the write's own relabel finds none, and set again after it, in
 * scope `own`, in one transaction with the write. A write that fails leaves the wait as it was.
 */
export function ownLabelsWait(db: Database, id: string, from: string, write: () => string): string {
  const map = deferredOf(db)
  const waiting = map.get(id)
  map.delete(id)
  try {
    // The text and its wait land together, or neither does.
    return db.transaction(() => {
      const upTo = write()
      setWait(db, id, { from: waiting?.from ?? from, scope: 'own', upTo })
      usedUp.get(db)?.delete(id)
      return upTo
    })()
  } catch (error) {
    if (waiting !== undefined) map.set(id, waiting)
    else map.delete(id)
    throw error
  }
}

/**
 * The labels that wait for a typing's end, as they stand: the answer makes
 * them wait again as they did, for a write read ahead or refused, whose
 * rollback puts back the index alone (backlog #1854). The table rolls back
 * with the write.
 */
export function deferredAsTheyStand(db: Database): () => void {
  const waits = waitsOf(db)
  const map = new Map(waits.map)
  const lifted = new Map(waits.lifted)
  return () => {
    waits.map = map
    waits.lifted = lifted
  }
}

/**
 * The value `valueId`'s label as the files write it: its own, or its node's
 * name, the one a rename's typing still defers its labels from (EA15b part 2).
 */
export function writtenLabel(db: Database, valueId: string): string | undefined {
  const row = statement(
    db,
    'SELECT v.value, v.ref_block_id AS ref, b.content, b.kind FROM block_property_values v LEFT JOIN blocks b ON b.id = v.ref_block_id WHERE v.id = ?',
  ).get(valueId) as { value: string; ref: string | null; content: string | null; kind: string | null } | undefined
  if (row === undefined) return undefined
  const content = row.ref !== null && row.content !== null ? (deferredLabelsFrom(db, row.ref) ?? row.content) : row.content
  return shownLabel(row.value, row.ref, content, row.kind)
}

/** Whether some block's typing defers its labels: the files hold the names from before it. */
export function labelsDeferred(db: Database): boolean {
  return deferredOf(db).size > 0
}

/** The text a block's labels still read while its typing defers them; undefined when none wait. */
export function deferredLabelsFrom(db: Database, id: string): string | undefined {
  return deferredOf(db).get(id)?.from
}

/** Whether `id`'s labels wait for the projection (scope `own`): one a start finds was left by the run before (#2427). */
export function ownLabelsWaiting(db: Database, id: string): boolean {
  return deferredOf(db).get(id)?.scope === 'own'
}

/**
 * The block's wait, taken from memory. `clear` takes it from the table too,
 * in the caller's transaction; else it stays there, lifted, for a typing save
 * to set again or the write's receipt to clear. One of a typing is held for
 * the write's receipt (`keepRelabelReceipt`).
 */
function takeWait(db: Database, id: string, clear: boolean): Deferral | undefined {
  const waits = waitsOf(db)
  const waiting = waits.map.get(id)
  if (waiting !== undefined) {
    waits.map.delete(id)
    if (clear) dropStored(db, waits, id)
    else waits.lifted.set(id, waiting)
  }
  if (waiting === undefined || waiting.scope === 'own') usedUp.get(db)?.delete(id)
  else {
    let used = usedUp.get(db)
    if (used === undefined) usedUp.set(db, (used = new Map<string, string>()))
    used.set(id, waiting.from)
  }
  return waiting
}

/**
 * The text the block's labels still read, if its typing deferred them. Clears
 * it, and holds it for the write's receipt (`keepRelabelReceipt`). A wait of
 * the projection's settles here, the person's own rows relabelled up to the
 * text it wrote, which the caller's relabel goes on from (#2421).
 */
export function takeDeferredLabels(db: Database, id: string): string | undefined {
  const waiting = takeWait(db, id, false)
  if (waiting?.scope !== 'own' || waiting.upTo === undefined) return waiting?.from
  const kind = (statement(db, 'SELECT kind FROM blocks WHERE id = ?', { pluck: true }).get(id) as string | null | undefined) ?? null
  relabelOwnRows(db, id, { content: waiting.from, kind }, { content: waiting.upTo, kind }, clockNow())
  return waiting.upTo
}

/** The edit ended, or a shared row's text rested: the labels that waited follow, once, in the rows their wait names, the wait cleared in the same transaction. Returns what changed. */
export function settleLabels(ctx: Ctx, id: string): RelabelReceipt | null {
  const { db } = ctx
  if (!deferredOf(db).has(id)) {
    usedUp.get(db)?.delete(id)
    return null
  }
  const receipt = db.transaction(() => {
    const waiting = present(takeWait(db, id, true))
    usedUp.get(db)?.delete(id)
    const row = statement(db, 'SELECT content, kind FROM blocks WHERE id = ?').get(id) as { content: string; kind: string | null } | undefined
    if (row === undefined) return null
    return relabel(db, id, { from: { content: waiting.from, kind: row.kind }, to: row }, clockNow(), waiting.scope)
  })()
  ctx.requestOrgSync()
  return receipt
}

/** The blocks whose typing defers their labels. */
export function deferredIds(db: Database): string[] {
  return [...deferredOf(db).keys()]
}

/** Each block whose typing defers its labels, with the text they still read: a large save's job defers them too (#1789). */
export function deferredLabels(db: Database): Array<[string, string]> {
  return [...deferredOf(db).entries()].map(([id, waiting]) => [id, waiting.from])
}

/** Every block whose labels still wait: the workspace is closing. */
export function settleAllLabels(ctx: Ctx): void {
  for (const id of deferredIds(ctx.db)) settleLabels(ctx, id)
}

/**
 * The workspace opened with a typing's waits the run before left, in a crash
 * (#2427): they follow now, as a close would have made them. The projection's
 * (scope `own`) settle at its start (`sharing/projection.ts`). Called as the session installs its catch-up (`session/catch-up.ts`).
 */
export function settleLeftTyping(ctx: Ctx): void {
  for (const [id, waiting] of [...deferredOf(ctx.db)]) if (waiting.scope === 'all') settleLabels(ctx, id)
}
