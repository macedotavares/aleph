// EA6's change sets (docs/plans/ea6-every-write-says-what-it-changed.md): each
// write names what it changed. The org writer's cases and its random walk
// (`test-support/writer-workspace.ts`) run with the writer's triggers on, as
// in the app, and after each step two things hold:
//
// - the triggers recorded every row the step wrote, by the check the app
//   runs under ALEPH_VERIFY_CHANGES: a diff of the tables, mapped by plain
//   code (`change-set-check.ts`);
// - what a window shows of every live block, read through the services the
//   window calls, changed only where the change set says: a list, a row, its
//   counts and marks, its fields, its References and inverse relations, a
//   tag's page, the trash, the definitions, the tags' settings.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { FORMULA_KIND, present, TAGS_BLOCK_ID, type BlockWithPlacement, type ChangeSet } from '@aleph/shared'
import {
  DIRECTOR,
  DONE,
  DAY,
  HOME,
  MENTION,
  NOTE_TAG,
  PERSON,
  PROJECT,
  SEARCH,
  SOURCE,
  STATUS,
  STEP,
  TASK,
  TODO,
  WRITE,
  seeded,
  storedFormula,
  walkOps,
  type Check,
} from '../../test-support/writer-workspace.js'
import { SCENARIOS } from '../../test-support/scenarios.js'
import { openDatabase } from './db/index.js'
import { loadWorkspace } from './org-sync/load.js'
import { OrgWriter } from './org-sync/org-writer.js'
import { ChangeSets, type ChangeSetBody } from './change-sets.js'
import { TrashHeldWatch } from './services/trash-held.js'
import { planReload, reloadByHeading } from './org-sync/reload-plan.js'
import type { Reloaded, WorkspaceTexts } from './org-sync/reload-types.js'
import { renderFolder, renderWorkspace } from './org-sync/sync.js'
import { reloadByFiles } from './org-sync/reload-files.js'
import { joinFolder, splitText } from '@aleph/org'
import { hostTimeZone } from '@aleph/shared'
import { filesReload } from '../../test-support/reload-harness.js'
import { changedOutside, reloadInSlices, rowsToChange } from '../../test-support/outside-reload.js'
import { settled, withDevices } from '../../test-support/devices.js'
import { renderTrash } from './org-sync/trash-render.js'
import type { Ctx } from './services/context.js'
import {
  getOrCreateDate,
} from './services/calendar-dates.js'
import { addTag, removeTag, renameTag } from './services/tag-edits.js'
import { createBlock, setBlockNote, setTaskState, updateBlock } from './services/block-edits.js'
import { addTagProperty, removeTagProperty, updateTagPropertyRequired } from './services/tag-schema.js'
import { syncTagTemplate } from './services/tag-blocks.js'
import { getBlockProperties, addPropertyValue, removePropertyValue } from './services/block-properties.js'
import { getPropertyDefinitions, updatePropertyDefinition } from './services/property-definitions.js'
import { readTaggedWindow } from './services/tagged-window.js'
import { movePlacement } from './services/placement-edits.js'
import { getBlockReferences, getInverseRelations } from './services/references.js'
import { getChildrenOf } from './services/child-rows.js'
import { readTrashWindows } from './services/trash-view.js'
import { listTagColors } from './services/tag-colors.js'
import { getTagExtends, setTagExtends } from './services/tag-extends.js'
import { canTick, getTagTask, setTagTask } from './services/tag-tasks.js'
import { listFileNodes } from './services/asset-links.js'
import { listClippingIds } from './services/clippings.js'
import { listCalendarDays } from './services/calendar-blocks.js'
import { getClippingsTag } from './services/tag-clippings.js'
import { getTagChildTag } from './services/tag-children.js'
import { setBlockView } from './services/views.js'
import { setBlockKind } from './services/search.js'
import { setSearchQuery } from './services/search-queries.js'
import { restoreBlock, trashBlock } from './services/trash.js'
import { setTagFieldSetting } from './services/tag-field-settings.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-change-sets-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** The index as a session holds it: the writer's triggers, the trash's watch and the change sets, the check on; `on`, a device's index, or the test's. */
function session(on: Database = db, name = 'change-set-misses.log'): { ctx: Ctx; changes: ChangeSets; misses: () => string } {
  const writer = new OrgWriter(on)
  writer.install()
  writer.render()
  const trashHeld = new TrashHeldWatch(on)
  trashHeld.install()
  const log = join(dir, name)
  const changes = new ChangeSets(on, log)
  changes.install()
  const ctx: Ctx = { db: on, requestOrgSync: () => { trashHeld.settle() } }
  return { ctx, changes, misses: () => (existsSync(log) ? readFileSync(log, 'utf8') : '') }
}

// --- What a window shows, read as the window reads it ------------------------

interface Shown {
  live: Set<string>
  /** Each live parent's rows, in order. */
  lists: Map<string, string[]>
  /** Each row by its placement: the block's, its tags, its counts and marks, its view place. */
  rows: Map<string, { parent: string; block: string; tags: string; facts: string; view: string }>
  /** Each block's parents. */
  parents: Map<string, Set<string>>
  fields: Map<string, string>
  ticks: Map<string, boolean>
  /** Lists of entries, each a block shown by one of its places: References, inverse relations, a tag's page. */
  references: Map<string, Entries & { clips: string }>
  inverse: Map<string, Entries>
  /** Each tag's page, by name. */
  tagged: Map<string, Entries>
  /** The trash's entries, and each entry's row: its block's, and its counts. */
  trash: { shown: string; rows: Map<string, { block: string; facts: string }> }
  definitions: string
  tagSettings: string
  /** Each tag's task setting, and the fields and options it shows. */
  tagTasks: Map<string, { shown: string; ids: string[] }>
  /** The whole lists the links draw from (file chips, quote marks, day years). */
  fileNodes: { shown: string; ids: string[] }
  clippings: { shown: string; ids: string[] }
  days: { shown: string; ids: string[] }
}

/**
 * A list of entries as shown, the blocks it shows, and each entry's row by
 * its block: the block's, its tags, its counts, marks and facts.
 */
interface Entries {
  shown: string
  blocks: string[]
  rows: Map<string, string>
}

const ids = (entries: ReadonlyArray<{ placement: { id: string } }>) => entries.map(e => e.placement.id)
const blocksOf = (entries: ReadonlyArray<{ block: { id: string } }>) => entries.map(e => e.block.id)
/** Each entry's row as it shows, by its place and block (EA6: an entry is a row its list brought). */
const entryRows = (entries: readonly BlockWithPlacement[]) =>
  new Map(
    entries.map(e => [
      `${e.placement.id} ${e.block.id}`,
      JSON.stringify([e.block, e.tags ?? [], e.placementCount, e.propValueRefCount, e.referenceCount, e.isClone ?? null, e.facts ?? null]),
    ]),
  )

function shown(ctx: Ctx): Shown {
  const live = new Set(ctx.db.prepare('SELECT id FROM blocks WHERE id NOT IN (SELECT block_id FROM trash) ORDER BY rowid').pluck().all() as string[])
  const parents = [...live]
  const lists = new Map<string, string[]>()
  const rows: Shown['rows'] = new Map()
  const parentsOf = new Map<string, Set<string>>()
  getChildrenOf(ctx, parents).forEach((children: BlockWithPlacement[], i) => {
    const parent = present(parents[i])
    lists.set(parent, children.map(c => c.placement.id))
    for (const c of children) {
      let into = parentsOf.get(c.block.id)
      if (into === undefined) parentsOf.set(c.block.id, (into = new Set()))
      into.add(parent)
      rows.set(c.placement.id, {
        parent,
        block: JSON.stringify(c.block),
        tags: JSON.stringify(c.tags ?? []),
        facts: JSON.stringify([c.placementCount, c.propValueRefCount, c.referenceCount, c.isClone ?? null, c.orphan ?? null, c.facts ?? null]),
        view: JSON.stringify(c.view ?? null),
      })
    }
  })
  const fields = new Map<string, string>()
  const ticks = new Map<string, boolean>()
  const references = new Map<string, Entries & { clips: string }>()
  const inverse = new Map<string, Entries>()
  for (const id of live) {
    fields.set(id, JSON.stringify(getBlockProperties(ctx, id)))
    ticks.set(id, canTick(ctx.db, id))
    const r = getBlockReferences(ctx, id, 1000, 0, 1000, 0, 1000, 0, null)
    references.set(id, {
      shown: JSON.stringify([
        ids(r.mentionedIn),
        r.mentionedInTotal,
        r.clonedIn.map(c => [c.parent.placement.id, c.clonedBlockId]),
        r.clonedInTotal,
        r.appearsAsProperty.map(g => [g.propertyId, ids(g.entries), g.total]),
        ids(r.usedByTags),
        ids(r.extendedBy),
        ids(r.clippings),
      ]),
      clips: JSON.stringify([r.clipDocument, ids(r.clippedFrom), ids(r.otherClippings)]),
      blocks: [
        ...blocksOf(r.mentionedIn),
        ...r.clonedIn.map(c => c.parent.block.id),
        ...r.appearsAsProperty.flatMap(g => blocksOf(g.entries)),
        ...blocksOf(r.usedByTags),
        ...blocksOf(r.extendedBy),
        ...blocksOf(r.clippings),
        ...blocksOf(r.clippedFrom),
        ...blocksOf(r.otherClippings),
      ],
      rows: entryRows([
        ...r.mentionedIn,
        ...r.clonedIn.map(c => c.parent),
        ...r.appearsAsProperty.flatMap(g => g.entries),
        ...r.usedByTags,
        ...r.extendedBy,
        ...r.clippings,
        ...r.clippedFrom,
        ...r.otherClippings,
      ]),
    })
    const relations = getInverseRelations(ctx, id)
    inverse.set(id, {
      shown: JSON.stringify(relations.map(rel => [rel.name, rel.propertyIds, ids(rel.entries)])),
      blocks: relations.flatMap(rel => blocksOf(rel.entries)),
      rows: entryRows(relations.flatMap(rel => rel.entries)),
    })
  }
  const tagBlocks = ctx.db
    .prepare(`SELECT b.id, b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash)`)
    .all(TAGS_BLOCK_ID) as Array<{ id: string; content: string }>
  const names = new Set([...(ctx.db.prepare('SELECT DISTINCT tag FROM block_tags').pluck().all() as string[]), ...tagBlocks.map(t => t.content)])
  const tagged = new Map(
    [...names].map(name => {
      const page = readTaggedWindow(ctx, name, 0, 200).rows
      return [name, { shown: JSON.stringify(ids(page)), blocks: blocksOf(page), rows: entryRows(page) }]
    }),
  )
  return {
    live,
    lists,
    rows,
    parents: parentsOf,
    fields,
    ticks,
    references,
    inverse,
    tagged,
    trash: trashShown(ctx),
    definitions: JSON.stringify(getPropertyDefinitions(ctx)),
    tagSettings: JSON.stringify([listTagColors(ctx), tagBlocks.map(t => [getTagExtends(ctx, t.id), getTagChildTag(ctx, t.id)]), getClippingsTag(ctx)]),
    tagTasks: new Map(
      tagBlocks.map(t => {
        const task = getTagTask(ctx, t.id)
        return [t.id, { shown: JSON.stringify(task), ids: task.fields.flatMap(f => [f.id, ...f.options.map(o => o.id)]) }]
      }),
    ),
    fileNodes: (() => {
      const nodes = listFileNodes(ctx)
      return { shown: JSON.stringify(nodes), ids: nodes.map(n => n.id) }
    })(),
    clippings: (() => {
      const ids = listClippingIds(ctx)
      return { shown: JSON.stringify(ids), ids }
    })(),
    days: (() => {
      const days = listCalendarDays(ctx.db)
      return { shown: JSON.stringify(days), ids: days.map(d => d.blockId) }
    })(),
  }
}

function trashShown(ctx: Ctx): Shown['trash'] {
  const entries = present(readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]).rows
  return {
    shown: JSON.stringify(entries.map(e => [e.ids, e.trashedAt, e.entry.placement.id])),
    rows: new Map(
      entries.map(e => [e.entry.block.id, { block: JSON.stringify(e.entry.block), facts: JSON.stringify([e.entry.placementCount, e.entry.referenceCount]) }]),
    ),
  }
}

/**
 * What a window would show wrongly after landing `changes`: each difference
 * between `before` and `after` that the change set doesn't name, by the
 * kinds that land it (docs/plans/ea6-every-write-says-what-it-changed.md,
 * The window lands change sets).
 */
function unnamed(before: Shown, after: Shown, changes: ChangeSetBody | null): string[] {
  if (changes?.all === true) return []
  const c = changes ?? { blocks: [], lists: [], places: [], tags: [], tagNames: [], fields: [], refs: [], queries: [], results: [], related: [], globals: [] }
  const has = (xs: ReadonlyArray<string | null>, id: string | null) => xs.includes(id)
  const global = (g: ChangeSet['globals'][number]) => c.globals.includes(g)
  // A row's counts and marks are read again for a block named in any of these.
  // A tag block's count is its carriers': a tag whose carriers changed names
  // its tag block in refs, and the tags it extends theirs.
  // A row's own list counts its rows and its tasks (`RowFacts`): a list named is its row's facts too.
  const facts = (id: string) => has(c.blocks, id) || has(c.places, id) || has(c.refs, id) || has(c.fields, id) || has(c.tags, id) || has(c.lists, id)
  // A row's links draw their targets' tags (`RowFacts.links`): a window reads
  // a list again whose rows link to a node whose tags changed, or one that
  // went to the trash or came back, as it knows from the rows it shows.
  const relinked = new Set([...c.tags, ...(global('trash') ? c.blocks : [])])
  const linksNamed = (...shown: string[]) =>
    shown.some(row => {
      const links = (JSON.parse(row) as unknown[]).flat().find((x): x is { links: Record<string, unknown> } => typeof x === 'object' && x !== null && 'links' in x)
      return links !== undefined && Object.keys(links.links).some(id => relinked.has(id))
    })
  // A tag's page, for a tag whose carriers changed: the drain names the tags
  // it extends too, so a window needs no lineage.
  const carriers = (name: string) => c.tagNames.includes(name)
  // An entry shows its block by one of its places, which the block's row
  // brings, and a tag's page keeps its entries newest first: a list of
  // entries changed with an entry's places or its row is named so.
  const entryMoved = (was: Entries, is: Entries) => [...was.blocks, ...is.blocks].some(id => has(c.places, id) || has(c.blocks, id))
  const out: string[] = []
  // An entry is a row its list brought (EA6): its block, tags, counts and
  // facts change only where a kind that lands a row names its block.
  const entryRowsNamed = (label: string, was: Entries, is: Entries) => {
    for (const [key, row] of is.rows) {
      const before = was.rows.get(key)
      const block = present(key.split(' ')[1])
      if (before !== undefined && before !== row && !facts(block) && !linksNamed(before, row)) out.push(`the entry of ${block} in ${label}: ${before} → ${row}`)
    }
  }
  const both = [...after.live].filter(id => before.live.has(id))

  for (const parent of both) {
    const was = before.lists.get(parent) ?? []
    const is = after.lists.get(parent) ?? []
    if (JSON.stringify(was) !== JSON.stringify(is) && !has(c.lists, parent)) out.push(`the rows under ${parent}`)
  }
  const rowsOf = (parent: string) =>
    [before, after].flatMap(s => (s.lists.get(parent) ?? []).map(placement => JSON.parse(present(s.rows.get(placement)).block).id as string))
  for (const [placement, is] of after.rows) {
    const was = before.rows.get(placement)
    if (was?.parent !== is.parent || !before.live.has(is.parent)) continue
    const block = JSON.parse(is.block).id as string
    if (was.block !== is.block && !has(c.blocks, block)) out.push(`the row of ${block}: ${was.block} → ${is.block}`)
    if (was.tags !== is.tags && !has(c.tags, block)) out.push(`the tags of ${block}`)
    if (was.facts !== is.facts && !facts(block) && !linksNamed(was.facts, is.facts)) out.push(`the counts and marks of ${block}: ${was.facts} → ${is.facts}`)
    // A list whose view sorts, filters or groups is read whole when one of
    // its rows changes, since the row may move in it.
    if (was.view !== is.view && !has(c.lists, is.parent) && !rowsOf(is.parent).some(id => has(c.blocks, id) || has(c.fields, id) || has(c.tags, id))) {
      out.push(`the view place of ${block} under ${is.parent}`)
    }
  }
  const fieldsNamed = (id: string) => has(c.fields, id) || has(c.tags, id) || global('definitions') || global('tag-settings')
  // A list landing brings its open rows' lists, a level at a time: what a
  // row has from where it is (the Calendar's years, months and days) comes
  // with a list named above it.
  const listAbove = (id: string): boolean => {
    let level = new Set([id])
    for (let depth = 0; depth < 4 && level.size > 0; depth++) {
      const up = new Set<string>()
      for (const at of level) for (const s of [before, after]) for (const p of s.parents.get(at) ?? []) up.add(p)
      if ([...up].some(p => has(c.lists, p) || has(c.places, p))) return true
      level = up
    }
    return false
  }
  for (const id of both) {
    if (before.fields.get(id) !== after.fields.get(id) && !fieldsNamed(id)) out.push(`the fields of ${id}: ${String(before.fields.get(id))} → ${String(after.fields.get(id))}`)
    if (before.ticks.get(id) !== after.ticks.get(id) && !fieldsNamed(id) && !facts(id) && !listAbove(id)) out.push(`whether ${id} can be ticked`)
    const references = [present(before.references.get(id)), present(after.references.get(id))] as const
    entryRowsNamed(`the References of ${id}`, ...references)
    if (references[0].shown !== references[1].shown) {
      // A field's heading or part-of switch, its own or a tag's, moves its
      // holders between References and a named section: the definitions.
      const named = has(c.refs, id) || has(c.places, id) || has(c.lists, id) || global('definitions') || entryMoved(...references)
      if (!named) out.push(`the References of ${id}: ${references[0].shown} → ${references[1].shown}`)
    }
    // A clipping's lists (its PDF's rows, the other clippings; 2026-11-13):
    // its page reads them again on the clippings, a file link and the trash
    // besides its own topic (useBlockReferences).
    if (references[0].clips !== references[1].clips) {
      const named = has(c.refs, id) || has(c.places, id) || has(c.lists, id) || global('clippings') || global('trash') ||
        c.refs.some(r => r !== null && !/^[0-9a-z]{8}-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{12}$/.test(r)) || entryMoved(...references)
      if (!named) out.push(`the clippings on the page of ${id}: ${references[0].clips} → ${references[1].clips}`)
    }
    const inverse = [present(before.inverse.get(id)), present(after.inverse.get(id))] as const
    entryRowsNamed(`the inverse relations of ${id}`, ...inverse)
    if (inverse[0].shown !== inverse[1].shown && !has(c.refs, id) && !global('definitions') && !entryMoved(...inverse)) {
      out.push(`the inverse relations of ${id}`)
    }
  }
  for (const [name, is] of after.tagged) {
    const was = before.tagged.get(name)
    if (was !== undefined) entryRowsNamed(`the page of #${name}`, was, is)
    if (was !== undefined && was.shown !== is.shown && !carriers(name) && !entryMoved(was, is)) out.push(`the page of #${name}`)
  }
  if (before.trash.shown !== after.trash.shown && !global('trash')) out.push('the trash')
  for (const [id, is] of after.trash.rows) {
    const was = before.trash.rows.get(id)
    if (was === undefined) continue
    if (was.block !== is.block && !has(c.blocks, id)) out.push(`the trash's row of ${id}`)
    if (was.facts !== is.facts && !facts(id)) out.push(`the counts of the trash's row of ${id}`)
  }
  if (before.definitions !== after.definitions && !global('definitions')) out.push('the definitions')
  // The whole lists the links draw from, as a window lands them, which knows
  // only what it read before: the file nodes by a file link, or a change to
  // one; the clippings by their own kind, or one of them; the days by their
  // own global alone (E110): a day's note, times and mentions change nothing
  // the list shows.
  const touched = (ids: readonly string[]) => ids.some(id => has(c.blocks, id) || has(c.places, id) || has(c.refs, id) || has(c.tags, id) || has(c.fields, id))
  if (before.fileNodes.shown !== after.fileNodes.shown && !c.refs.some(r => !/^[0-9a-z]{8}-/.test(r)) && !touched(before.fileNodes.ids)) {
    out.push('the file nodes')
  }
  if (before.clippings.shown !== after.clippings.shown && !global('clippings') && !touched(before.clippings.ids)) out.push('the clippings')
  if (before.days.shown !== after.days.shown && !global('days')) out.push('the calendar days')
  if (before.tagSettings !== after.tagSettings && !global('tag-settings')) out.push("the tags' settings")
  // A tag's task setting shows its fields' definitions and their options.
  for (const [id, is] of after.tagTasks) {
    const was = before.tagTasks.get(id)
    if (was === undefined || was.shown === is.shown || global('tag-settings') || global('definitions')) continue
    const named = (shown: string) => has(c.blocks, shown) || has(c.lists, shown) || has(c.places, shown)
    if (![...was.ids, ...is.ids].some(named)) out.push(`the task setting of ${id}`)
  }
  return out
}

/** A `check` that drains after each step, and holds both checks; and what the steps' change sets were. */
function checking(ctx: Ctx, changes: ChangeSets, misses: () => string): { check: Check; sent: ChangeSetBody[] } {
  let before = shown(ctx)
  const sent: ChangeSetBody[] = []
  const check = (label: string) => {
    const body = changes.drain()
    if (body !== null) sent.push(body)
    const missed = misses()
    if (missed !== '') expect.fail(`${label}: the change set missed rows the step wrote\n${missed}`)
    const after = shown(ctx)
    const wrong = unnamed(before, after, body)
    if (wrong.length > 0) expect.fail(`${label}: a window would show wrongly\n  ${wrong.join('\n  ')}\nchange set: ${JSON.stringify(body)}`)
    before = after
  }
  return { check, sent }
}

describe('a change set names what each write changed', () => {
  for (const [name, run] of SCENARIOS) {
    it(name, () => {
      const { ctx, changes, misses } = session()
      run(ctx, checking(ctx, changes, misses).check)
      expect(misses()).toBe('')
    })
  }

  it("a day's heading written into the table, as a reload of a file edited outside writes it, names the days", () => {
    const { ctx, changes, misses } = session()
    const { check } = checking(ctx, changes, misses)
    db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('2026-09-29 Tuesday', DAY)
    check("a day's heading changed outside Aleph")
    expect(listCalendarDays(db).map(d => d.iso)).toContain('2026-09-29')
  })

  // A large write rolled back (EA15d part 4): its slices' change sets were
  // sent, the rollback undoes them with no change set of its own, and every
  // window reads everything again. The check starts again from the tables.
  it('a write drained in slices, then rolled back, leaves the check nothing to miss, and the next write is held as any', () => {
    const { ctx, changes, misses } = session()
    db.exec('BEGIN IMMEDIATE')
    createBlock(ctx, 'a slice of a large write', null, DAY, 'a0')
    expect(changes.drain()).not.toBeNull()
    db.exec('ROLLBACK')
    changes.dropAll()
    expect(misses()).toBe('')
    expect(changes.drain()).toBeNull()
    // A write past the check's own record still fails it.
    db.prepare('UPDATE blocks SET note = ? WHERE id = ?').run('written behind the record', DAY)
    db.exec('DELETE FROM temp.change_set')
    changes.drain()
    expect(misses()).toContain(`block ${DAY}`)
  })

  /** The globals the writes since the last drain named: the drain must have said something. */
  const globalsOf = (changes: ChangeSets): string[] => {
    const body = changes.drain()
    expect(body).not.toBeNull()
    return body?.globals ?? []
  }

  it('a note on a day and a row under it name no days', () => {
    const { ctx, changes } = session()
    setBlockNote(ctx, DAY, 'Bring the blue folder')
    expect(globalsOf(changes)).not.toContain('days')
    createBlock(ctx, 'under it', null, DAY, 'a0')
    expect(globalsOf(changes)).not.toContain('days')
  })

  // The formulas' keeper reads again the rows that are formulas or were (FX2,
  // `services/formula-kept.ts`): made, written, turned back, trashed and
  // restored. A write to any other row names none, so the keeper runs no
  // statement for it.
  it('names the rows that are formulas or were, and no other, to the formulas’ keeper', () => {
    const { ctx, changes } = session()
    const formulaRows = () => changes.drain()?.formulaRows ?? []
    updateBlock(ctx, STEP, 'Text', null)
    expect(formulaRows()).toEqual([])
    setBlockKind(ctx, STEP, FORMULA_KIND)
    expect(formulaRows()).toEqual([STEP])
    updateBlock(ctx, STEP, storedFormula('Total =SUM(ABOVE)'), null)
    expect(formulaRows()).toEqual([STEP])
    setBlockNote(ctx, STEP, 'A note')
    expect(formulaRows()).toEqual([])
    trashBlock(ctx, STEP)
    expect(formulaRows()).toEqual([STEP])
    restoreBlock(ctx, STEP)
    expect(formulaRows()).toEqual([STEP])
    setBlockKind(ctx, STEP, null)
    expect(formulaRows()).toEqual([STEP])
    const made = createBlock(ctx, storedFormula('=1'), null, HOME, 'zz').block.id
    expect(formulaRows()).toEqual([])
    setBlockKind(ctx, made, FORMULA_KIND)
    expect(formulaRows()).toEqual([made])
  })

  it('a row whose text holds a date names no days', () => {
    const { ctx, changes } = session()
    updateBlock(ctx, PROJECT, 'Met on 2026-09-30 Wednesday', null)
    expect(globalsOf(changes)).not.toContain('days')
  })

  it('names nothing for a write that changes nothing', () => {
    const { ctx, changes } = session()
    // The open's own writes are the writer's: nothing is pending.
    expect(changes.drain()).toBeNull()
    db.prepare('UPDATE blocks SET content = content, updated_at = updated_at WHERE id = ?').run(STEP)
    db.prepare('UPDATE placements SET position = position WHERE block_id = ?').run(STEP)
    expect(changes.drain()).toBeNull()
    // A day found, where a day made writes.
    getOrCreateDate(ctx, 2026, 9, 30)
    expect(changes.drain()).toBeNull()
    // A write rolled back leaves nothing either.
    expect(() =>
      db.transaction(() => {
        db.prepare("UPDATE blocks SET content = 'gone' WHERE id = ?").run(STEP)
        throw new Error('rolled back')
      })(),
    ).toThrow('rolled back')
    expect(changes.drain()).toBeNull()
  })

  it('records a row written twice before a drain once, and the write goes through', () => {
    const { ctx, changes } = session()
    setBlockKind(ctx, STEP, 'code')
    setBlockKind(ctx, STEP, null)
    expect(present(changes.drain()).blocks).toContain(STEP)
  })

  it('names a trashed block, its parents and children, what it links to, and its tags', () => {
    const { ctx, changes } = session()
    setTaskState(ctx, MENTION, 'todo')
    changes.drain()
    trashBlock(ctx, MENTION)
    const body = present(changes.drain())
    expect(body.globals).toContain('trash')
    expect(body.blocks).toContain(MENTION)
    expect(body.lists).toContain(HOME)
    // Its mention of Ana no longer counts.
    expect(body.refs).toContain(PERSON)
    restoreBlock(ctx, MENTION)
    expect(present(changes.drain()).refs).toContain(PERSON)
  })

  it("names a stand-in's target when the stand-in moves, takes a tag, or takes a row", () => {
    const { ctx, changes } = session()
    // A row whose text is one link to Ana, whole: one of Ana's places.
    const standIn = createBlock(ctx, `[[id:${PERSON}][Ana]]`, null, PROJECT, 'zz')
    expect(present(changes.drain()).places).toContain(PERSON)
    movePlacement(ctx, standIn.placement.id, HOME, 'zz')
    expect(present(changes.drain()).places).toContain(PERSON)
    // A tag of its own makes it a node about the link, and no place.
    addTag(ctx, standIn.block.id, 'note')
    expect(present(changes.drain()).places).toContain(PERSON)
    removeTag(ctx, standIn.block.id, 'note')
    changes.drain()
    // With a row under it, it is a row of its own holding a link, and no
    // place (docs/plans/exact-clones.md, revised 2026-11-19).
    createBlock(ctx, 'under it', null, standIn.block.id, 'a0')
    expect(present(changes.drain()).places).toContain(PERSON)
  })

  it('names the node a value names, made or taken away: a field is one of its places', () => {
    const { ctx, changes } = session()
    const field = getBlockProperties(ctx, PROJECT).find(f => f.propertyId === DIRECTOR) ?? { id: 'cs-director', blockId: PROJECT, propertyId: DIRECTOR }
    const value = addPropertyValue(ctx, field, 'Ana', PERSON)
    expect(present(changes.drain()).places).toContain(PERSON)
    removePropertyValue(ctx, value.id)
    expect(present(changes.drain()).places).toContain(PERSON)
  })

  // A holder whose field has a heading, its own or its tag's, is listed
  // under it on the value's page, and out of References (inverse-by-tag.md).
  it("lands a holder moved between an option's References and a field's heading by the definitions", () => {
    const { ctx, changes, misses } = session()
    const { check } = checking(ctx, changes, misses)
    const holders = () => getBlockReferences(ctx, TODO, 1000, 0, 1000, 0, 1000, 0, null).appearsAsProperty.flatMap(g => g.entries.map(e => e.block.id))
    expect(holders()).toContain(WRITE)
    setTagFieldSetting(ctx, STATUS, 'task', { inverseName: 'Steps' })
    expect(holders()).not.toContain(WRITE)
    check("a tag's heading for the field")
    setTagFieldSetting(ctx, STATUS, 'task', { inverseName: null })
    expect(holders()).toContain(WRITE)
    check("the tag's heading taken away")
    updatePropertyDefinition(ctx, STATUS, { partOf: true })
    expect(holders()).not.toContain(WRITE)
    check("the field's own part-of switch")
    updatePropertyDefinition(ctx, STATUS, { partOf: false })
    check("the field's own part-of switch off")
  })

  it('names a search node whose query changed, and a list whose view changed', () => {
    const { ctx, changes } = session()
    setSearchQuery(ctx, 'fd000000-0000-4000-a000-000000000009', { filter: { kind: 'relation', target: PERSON } } as never)
    expect(present(changes.drain()).queries).toEqual(['fd000000-0000-4000-a000-000000000009'])
    setBlockView(ctx, HOME, { sort: { by: 'created', propertyId: null, desc: true }, groupPropertyId: null, hideDone: false, showFields: null, showPath: false })
    expect(present(changes.drain()).lists).toContain(HOME)
  })

  it("names a tag's carriers, and the carriers of the tags extending it, when its fields change", () => {
    const { ctx, changes } = session()
    addTag(ctx, STEP, 'note')
    changes.drain()
    updateTagPropertyRequired(ctx, 'task', STATUS, true)
    const body = present(changes.drain())
    // #task's own carrier, and #note's, which extends it.
    expect(body.fields).toEqual(expect.arrayContaining([WRITE, STEP]))
    expect(body.globals).toEqual(expect.arrayContaining(['tag-settings', 'definitions']))
  })

  // Whether a carrier's empty field fills as a tag comes (`RowFacts.fills`)
  // follows its definition's default and its switch to take the row above's:
  // a change to either names the carriers. A rename names only the field's
  // holders, whose rows carry its name: not a carrier holding no value.
  it("names a field's carriers when its default or its switch to take the row above's changes", () => {
    const { ctx, changes } = session()
    addTag(ctx, STEP, 'note')
    changes.drain()
    updatePropertyDefinition(ctx, STATUS, { fromParent: true })
    expect(present(changes.drain()).fields).toEqual(expect.arrayContaining([WRITE, STEP]))
    updatePropertyDefinition(ctx, STATUS, { defaultValue: `[[id:${TODO}][Todo]]` })
    expect(present(changes.drain()).fields).toEqual(expect.arrayContaining([WRITE, STEP]))
    updatePropertyDefinition(ctx, STATUS, { name: 'state' })
    expect(present(changes.drain()).fields).not.toContain(STEP)
  })
})

/**
 * The walk's length. Each step reads all a window could show of every live
 * block, about 15 ms at 600 steps: `ALEPH_WALK_STEPS` walks further, as
 * after a change to what a change set names (2,000 steps took 70 s,
 * 2026-10-23).
 */
const STEPS = Number(process.env['ALEPH_WALK_STEPS'] ?? 600)

describe("a random walk over the writer's operations, and the rest of a change set's kinds", () => {
  it(`${STEPS} steps, each change set naming what its step changed`, async () => {
    const { ctx, changes, misses } = session()
    const { check } = checking(ctx, changes, misses)
    const random = seeded()
    const { ops, at, pick } = walkOps(ctx, random)
    const live = () =>
      db
        .prepare(
          'SELECT b.id FROM blocks b WHERE b.id NOT IN (SELECT block_id FROM trash) AND b.kind IS NULL ' +
            "AND b.id NOT IN (SELECT id FROM property_definitions) AND b.id NOT LIKE '00000000-0000-0000-0000-%' " +
            'AND EXISTS (SELECT 1 FROM placements p WHERE p.block_id = b.id AND p.parent_id != ?) ORDER BY b.rowid',
        )
        .pluck()
        .all(TAGS_BLOCK_ID) as string[]
    ops.push(
      // A row whose whole text is one link: a place of its node while nothing
      // is under it (docs/plans/exact-clones.md, revised 2026-11-19).
      () => updateBlock(ctx, pick(live()), `[[id:${pick(live())}][x]]`, null),
      () => { trashBlock(ctx, pick(live())) },
      () => setTagExtends(ctx, NOTE_TAG, random() < 0.5 ? [] : ['task']),
      () => setTagTask(ctx, TASK, random() < 0.5 ? null : { mode: 'on', fieldId: STATUS, doneId: DONE, todoId: TODO }),
      () => { setSearchQuery(ctx, SEARCH, { filter: { kind: 'relation', target: pick(live()) } } as never) },
      () =>
        { setBlockView(
          ctx,
          pick([HOME, ...live()]),
          random() < 0.3
            ? null
            : { sort: { by: 'field', propertyId: STATUS, desc: random() < 0.5 }, groupPropertyId: random() < 0.5 ? DIRECTOR : null, hideDone: random() < 0.5, showFields: random() < 0.5 ? [DIRECTOR] : null, showPath: false },
        ) },
      () => {
        const values = db.prepare('SELECT id FROM block_property_values ORDER BY rowid').pluck().all() as string[]
        if (values.length > 0) removePropertyValue(ctx, pick(values))
      },
      () => updatePropertyDefinition(ctx, STATUS, { name: pick(['status', 'state']) }),
      // A field's fill settings: its default, and its switch to take the row above's.
      () => updatePropertyDefinition(ctx, DIRECTOR, { defaultValue: random() < 0.5 ? null : `[[id:${pick(live())}][x]]` }),
      () => updatePropertyDefinition(ctx, STATUS, { fromParent: random() < 0.5 }),
      () => { renameTag(ctx, pick(['idea', 'thought']), pick(['idea', 'thought'])) },
      () => (random() < 0.5 ? addTagProperty : removeTagProperty)(ctx, 'task', DIRECTOR),
    )
    for (at.n = 0; at.n < STEPS; at.n++) {
      // A statement's native memory goes back when the process yields.
      if (at.n % 100 === 0) await new Promise(resolve => setImmediate(resolve))
      try {
        pick(ops)()
      } catch {
        // A refused operation changes nothing, or rolls back what it began.
      }
      check(`step ${at.n}`)
    }
    expect(at.n).toBe(STEPS)
    expect(misses()).toBe('')
  }, 300_000)
})

// --- A reload of files edited outside, held to what a window shows (test audit W20) ---

/** The text and the trash file the index holds, as a save writes them. */
function savedTexts(): WorkspaceTexts {
  const { text, written } = renderWorkspace(db)
  return { text, trash: renderTrash(db, written).text }
}

/** A heading's level. */
const stars = (lines: string[], at: number) => /^\*+/u.exec(lines[at] ?? '')?.[0].length ?? 1

/** `text` with the subtree of the heading holding `id` changed by `change`, which gets the lines, the heading's line and the line after its subtree. */
function editing(text: string, id: string, change: (lines: string[], at: number, end: number) => void): string {
  const lines = text.split('\n')
  const idAt = lines.indexOf(`:ID: ${id}`)
  if (idAt === -1) throw new Error(`no heading holds ${id}`)
  let at = idAt
  while (!/^\*+ /u.test(lines[at] ?? '')) at--
  const level = stars(lines, at)
  let end = at + 1
  while (end < lines.length && !(/^\*+ /u.test(lines[end] ?? '') && stars(lines, end) <= level)) end++
  change(lines, at, end)
  return lines.join('\n')
}

/** A line set in the drawer of the heading holding `id`: replacing the one with that key, or added last. */
function withLine(text: string, id: string, key: string, line: string | null): string {
  return editing(text, id, (lines, at) => {
    const close = lines.indexOf(':END:', at)
    const own = lines.findIndex((l, i) => i > at && i < close && l.startsWith(`${key} `))
    lines.splice(own === -1 ? close : own, own === -1 ? 0 : 1, ...(line === null ? [] : [line]))
  })
}

/** Edits as Emacs makes them, each of the writer's workspace, by name. */
const RELOAD_EDITS: ReadonlyArray<readonly [string, (text: string) => string]> = [
  ['a row retitled', (t) => editing(t, STEP, (lines, at) => void (lines[at] = `${lines[at] ?? ''} edited`))],
  [
    'a row added under a project',
    (t) => editing(t, PROJECT, (lines, at, end) => void lines.splice(end, 0, `${'*'.repeat(stars(lines, at) + 1)} A row typed in Emacs`)),
  ],
  ['a row removed with the row under it', (t) => editing(t, STEP, (lines, at, end) => void lines.splice(at, end - at))],
  ['a row copied with its ids', (t) => editing(t, STEP, (lines, at, end) => void lines.splice(end, 0, ...lines.slice(at, end)))],
  ['a tag typed on a heading', (t) => editing(t, PERSON, (lines, at) => void (lines[at] = `${lines[at] ?? ''}  :note:`))],
  [
    'a field’s value changed',
    // A value is a line under its property's heading in the node's Properties outline (docs/plans/fields-as-rows.md).
    (t) => editing(t, WRITE, (lines, at, end) => {
      const line = lines.findIndex((l, i) => i > at && i < end && l.endsWith(`[[id:${TODO}][Todo]]`))
      if (line === -1) throw new Error('no Todo value under the row')
      lines[line] = (lines[line] ?? '').replace(`[[id:${TODO}][Todo]]`, `[[id:${DONE}][Done]]`)
    }),
  ],
  ['a note typed under a row', (t) => editing(t, STEP, (lines, at) => void lines.splice(lines.indexOf(':END:', at) + 1, 0, 'A line typed in Emacs.'))],
  ['a search node’s query changed', (t) => withLine(t, SEARCH, ':QUERY:', `:QUERY: {"filter":{"kind":"relation","relation":"child-of","target":"${PERSON}"}}`)],
  ['a list’s view set', (t) => withLine(t, PROJECT, ':SORT:', ':SORT: text desc')],
  ['a tag’s colour changed', (t) => withLine(t, TASK, ':COLOR:', ':COLOR: red')],
  ['a tag no longer extending', (t) => withLine(t, NOTE_TAG, ':EXTENDS:', null)],
  ['a field renamed', (t) => editing(t, STATUS, (lines, at) => void (lines[at] = '** state'.replace('**', '*'.repeat(stars(lines, at)))))],
  ['a row added to a day', (t) => editing(t, DAY, (lines, at, end) => void lines.splice(end, 0, `${'*'.repeat(stars(lines, at) + 1)} Another thing happened`))],
  [
    'a link line added under Home',
    (t) => editing(t, HOME, (lines, at, end) => void lines.splice(end, 0, `${'*'.repeat(stars(lines, at) + 1)} [[id:${MENTION}][Lunch]]`)),
  ],
]

/** A task ticked outside: the reload deletes and writes the row again, and its change set names the lists whose counts changed. */
const TICKED = (t: string) => editing(t, WRITE, (lines, at) => void (lines[at] = (lines[at] ?? '').replace('TODO', 'DONE')))

describe("a reload by heading's change sets, held to what a window shows", () => {
  /** Reload `edit` of the saved text into the session's index and run the check on the reload's change set. */
  function reloaded(edit: (text: string) => string, inSteps = false): ChangeSetBody[] {
    const { ctx, changes, misses } = session()
    const { check, sent } = checking(ctx, changes, misses)
    const before = savedTexts()
    const after: WorkspaceTexts = { text: edit(before.text), trash: before.trash }
    const opts = {
      syncTagTemplate: (d: Database, tag: string, at: number) => {
        syncTagTemplate({ db: d, requestOrgSync: () => {} }, tag, at)
      },
    }
    let done: Reloaded
    if (inSteps) {
      const plan = planReload(db, before, after, opts)
      if (!('steps' in plan)) done = plan
      else {
        db.pragma('foreign_keys = OFF')
        db.exec('BEGIN IMMEDIATE')
        // A reload's steps are one change to a window: it hears of them once they all ran, the way a take's landing is told.
        let step = plan.steps.next()
        while (step.done !== true) step = plan.steps.next()
        db.exec('COMMIT')
        db.pragma('foreign_keys = ON')
        done = step.value
      }
    } else done = reloadByHeading(db, before, after, opts)
    expect(done.ok, 'the reload took the edit').toBe(true)
    check('the reload')
    return sent
  }

  for (const [name, edit] of RELOAD_EDITS) {
    it(`after ${name}, the change set names what the window shows differently`, () => {
      expect(reloaded(edit).length).toBeGreaterThan(0)
    })
  }

  it('after a task ticked, the change set names the lists whose counts changed', () => {
    expect(reloaded(TICKED).length).toBeGreaterThan(0)
  })

  it('after the same edits driven a step at a time inside one transaction, the change set of the whole holds', () => {
    const names = ['a row retitled', 'a row added under a project', 'a tag typed on a heading', 'a field’s value changed', 'a list’s view set']
    const chosen = RELOAD_EDITS.filter(([name]) => names.includes(name))
    expect(chosen).toHaveLength(names.length)
    reloaded((t) => chosen.reduce((text, [, edit]) => edit(text), t), true)
  })

  for (let seed = 1; seed <= 12; seed++) {
    it(`after random edits, a few at a time, seed ${String(seed)}`, () => {
      const random = seeded(seed)
      const sent = reloaded((t) => {
        let text = t
        for (let n = 0; n < 3; n++) {
          const edit = RELOAD_EDITS[Math.floor(random() * RELOAD_EDITS.length)]?.[1]
          try {
            if (edit !== undefined) text = edit(text)
          } catch {
            // The row the edit names is gone from the text.
          }
        }
        return text
      })
      expect(sent.length).toBeGreaterThan(0)
    })
  }
})

describe("a reload by file's change sets, and a reload's in slices, held to what a window shows (test audit W20)", () => {
  const opts = {
    syncTagTemplate: (d: Database, tag: string, at: number) => {
      syncTagTemplate({ db: d, requestOrgSync: () => {} }, tag, at)
    },
  }

  /** The folder a save writes, `edit` made to it outside, reloaded by file (EA12a) into the session's index, the check run on its change set. */
  function byFiles(edit: (text: string) => string): ChangeSetBody[] {
    const { ctx, changes, misses } = session()
    const { check, sent } = checking(ctx, changes, misses)
    const { files, written } = renderFolder(db)
    const trash = renderTrash(db, written).text
    const after = splitText(edit(joinFolder(files).text), hostTimeZone())
    const done = reloadByFiles(db, filesReload(files, after, { before: trash, after: trash }), opts)
    expect(done.ok, 'the reload took the edit').toBe(true)
    check('the reload by file')
    return sent
  }

  /**
   * `edit` reloaded in slices, as the session runs a reload of many headings: each slice drains its change set and
   * its rows are held to it, and the window, whose calls wait behind the write (`WriteLine`: nothing reads half a
   * write), reads what any of them names once it commits. Its slices.
   */
  async function inSlices(held: ReturnType<typeof session>, edit: (text: string) => string): Promise<number> {
    const before = shown(held.ctx)
    const bodies: ChangeSetBody[] = []
    let slices = 0
    const drained = (label: string) => {
      const body = held.changes.drain()
      if (body !== null) bodies.push(body)
      const missed = held.misses()
      if (missed !== '') expect.fail(`${label}: the change set missed rows the step wrote\n${missed}`)
    }
    await reloadInSlices(db, edit, () => {
      drained(`slice ${String(++slices)}`)
    })
    drained('the commit')
    const all = <T,>(of: (b: ChangeSetBody) => readonly T[]) => bodies.flatMap(of)
    const heard: ChangeSetBody = {
      ...(bodies.some((b) => b.all === true) ? { all: true as const } : {}),
      blocks: all((b) => b.blocks),
      lists: all((b) => b.lists),
      places: all((b) => b.places),
      tags: all((b) => b.tags),
      tagNames: all((b) => b.tagNames),
      fields: all((b) => b.fields),
      refs: all((b) => b.refs),
      queries: all((b) => b.queries),
      results: all((b) => b.results),
      related: all((b) => b.related),
      globals: all((b) => b.globals),
    }
    const wrong = unnamed(before, shown(held.ctx), heard)
    if (wrong.length > 0) expect.fail(`a window would show wrongly once the reload committed\n  ${wrong.join('\n  ')}`)
    return slices
  }

  for (const [name, edit] of [...RELOAD_EDITS, ['a task ticked', TICKED] as const]) {
    it(`by file, after ${name}`, () => {
      expect(byFiles(edit).length).toBeGreaterThan(0)
    })

    it(`in slices, after ${name}`, async () => {
      expect(await inSlices(session(), edit)).toBeGreaterThan(0)
    })
  }

  it('in slices, after 40 rows changed outside and 12 made under one list', async () => {
    const held = session()
    const rows = rowsToChange(held.ctx)
    held.changes.drain()
    expect(await inSlices(held, (text) => changedOutside(text, rows))).toBeGreaterThan(1)
  })

  for (let seed = 1; seed <= 6; seed++) {
    it(`by file, after random edits, a few at a time, seed ${String(seed)}`, () => {
      const random = seeded(seed)
      const sent = byFiles((t) => {
        let text = t
        for (let n = 0; n < 3; n++) {
          const edit = RELOAD_EDITS[Math.floor(random() * RELOAD_EDITS.length)]?.[1]
          try {
            if (edit !== undefined) text = edit(text)
          } catch {
            // The row the edit names is gone from the text.
          }
        }
        return text
      })
      expect(sent.length).toBeGreaterThan(0)
    })
  }
})

// --- Another computer's take, held to what a window shows (test audit W21) ---

describe("a take's change sets, held to what a window shows (test audit W21)", () => {
  // Seeded from the files Aleph saved, as a computer new to the workspace is: the case that starts from a row only the
  // writer's own load makes is left out, as devices-cases.test.ts leaves it (W14).
  const LEFT_OUT = 'after a value takes children, loses them, and is shared'
  for (const [name, run] of SCENARIOS) {
    if (name.startsWith(LEFT_OUT)) continue
    it(`${name}, written on one computer and taken on the other`, async () => {
      await withDevices((a, b) => {
        const taker = session(b.ctx.db, 'taker-misses.log')
        const { check } = checking(taker.ctx, taker.changes, taker.misses)
        let crossed = 0
        run(a.ctx, (label) => {
          a.clock.now += 60_000
          settled(a)
          // As `exchange`, the taker's window told after its take and after what its settle writes, a pass at a time.
          for (let pass = 0; ; pass++) {
            if (pass === 6) throw new Error('the devices still write after six passes')
            const wrote = [a.doc.take(), b.doc.take()].some((took) => took !== null)
            check(`${label}, the take of pass ${String(pass)}`)
            settled(a)
            settled(b)
            check(`${label}, the settle of pass ${String(pass)}`)
            if (!wrote) break
          }
          crossed++
        })
        expect(crossed).toBeGreaterThan(0)
      })
    })
  }
})
