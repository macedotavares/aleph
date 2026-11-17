// A row's facts (EA6, ./row-facts.ts) are the reads they replace: over the
// org writer's cases and its random walk (`test-support/writer-workspace.ts`),
// every row each live parent lists carries the places `getPlaceCount` counts
// and the fields its bullet reads from `getBlockProperties`. And every entry
// a list of entries brings (References, inverse relations, unlinked
// mentions, a tag's page, the pinned rows, the Trash) carries what its row would read for
// itself: its block, its counts, its clone mark and its facts.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { generateKeyBetween } from '@aleph/shared'
import { HOME, PROJECT, SCENARIOS, SOURCE, STEP, seeded, walkOps, type Check } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { BlockWithPlacement } from '@aleph/shared'
import { createBlock, getBlock, getBlockProperties, getPlaceCount, getReferenceCount, getRenderingCount, readTaggedWindow } from './blocks.js'
import type { Ctx } from './context.js'
import { getBlockReferences, getChildren, getChildrenOf, getInverseRelations, getPinnedBlocks, getUnlinkedMentions, isClonePlacement } from './placements.js'
import { stampMadeAt } from './places.js'
import { setRowPreview } from './row-preview.js'
import { ROW_FACTS_CAP } from './row-facts.js'
import { repeatTask } from './task-repeat.js'
import { setBlockView } from './views.js'
import { readTrashWindows } from './trash-view.js'
import { countTasks } from '../../../src/lib/task.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-row-facts-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ctxOf = (): Ctx => ({ db, requestOrgSync: () => {} })

/** The kinds of fields the rows checked carried, so a walk that met none of one fails. */
const seen = new Set<string>()

/**
 * Each node `id`'s text links to, by the text itself, with its tags in the
 * order it carries them; null for one in the trash or no block.
 */
function linksRead(id: string): Record<string, string[] | null> {
  const text = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string
  const targets = [...new Set([...text.matchAll(/\[\[id:([0-9a-f-]{36})\]/g)].map(m => m[1]!))].sort()
  const out: Record<string, string[] | null> = {}
  for (const target of targets) {
    const live = db.prepare('SELECT 1 FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)').get(target) !== undefined
    out[target] = live
      ? (db.prepare('SELECT tag FROM block_tags WHERE block_id = ? ORDER BY created_at, rowid').pluck().all(target) as string[])
      : null
  }
  return out
}

/**
 * Whether a tick would move the task's dates on and leave it open: what
 * `repeatTask` does to it, run on a copy of its row that is rolled back.
 */
function repeatsRead(ctx: Ctx, id: string): boolean {
  const open = db.prepare("SELECT 1 FROM blocks WHERE id = ? AND task_state = 'todo'").get(id) !== undefined
  if (!open) return false
  db.exec('SAVEPOINT repeats_read')
  try {
    return repeatTask(db, id, Date.now()) !== null
  } finally {
    db.exec('ROLLBACK TO repeats_read')
    db.exec('RELEASE repeats_read')
  }
}

/** A row's facts as the per-block reads give them. */
function factsRead(ctx: Ctx, id: string) {
  const props = getBlockProperties(ctx, id)
  const fields = props.some(p => p.values.length > 0) ? 'held' : props.some(p => p.source === 'tag') ? 'shown' : 'none'
  const own = getChildren(ctx, id)
  return {
    places: getPlaceCount(ctx, id),
    fields,
    children: own.length,
    tasks: countTasks(own),
    links: linksRead(id),
    ...(repeatsRead(ctx, id) ? { repeats: true } : {}),
    ...(datedRead(id) ? { dated: true } : {}),
    ...originRead(id),
  }
}

/** Where the block came from, who changed it (F6), the place it was made in, and its card taken off, by its own row. */
function originRead(id: string): { origin?: string; changedBy?: string; madeAt?: string; previewOff?: true } {
  const row = db.prepare('SELECT origin, changed_by, made_at, preview_off FROM blocks WHERE id = ?').get(id) as { origin: string | null; changed_by: string | null; made_at: string | null; preview_off: number | null }
  return {
    ...(row.origin ? { origin: row.origin } : {}),
    ...(row.changed_by ? { changedBy: row.changed_by } : {}),
    ...(row.made_at ? { madeAt: row.made_at } : {}),
    ...(row.preview_off === 1 ? { previewOff: true as const } : {}),
  }
}

/** Whether the block has a planning line or a repeat done, by its own row. */
function datedRead(id: string): boolean {
  const row = db.prepare('SELECT planning, last_repeat FROM blocks WHERE id = ?').get(id) as { planning: string | null; last_repeat: number | null }
  return (row.planning !== null && row.planning !== '') || row.last_repeat !== null
}

/**
 * Every entry whose row differs from what the row would read for itself as
 * it mounts (`OutlineItem`): its block, its counts and clone mark, its facts.
 */
function wrongEntries(ctx: Ctx): string[] {
  const live = db.prepare('SELECT id FROM blocks WHERE id NOT IN (SELECT block_id FROM trash) ORDER BY rowid').pluck().all() as string[]
  const lists: Array<[string, BlockWithPlacement[]]> = []
  for (const id of live) {
    const r = getBlockReferences(ctx, id, 1000, 0, 1000, 0, 1000, 0, null)
    lists.push([`References of ${id}`, [
      ...r.mentionedIn,
      ...r.clonedIn.map(c => c.parent),
      ...r.appearsAsProperty.flatMap(g => g.entries),
      ...r.usedByTags,
      ...r.extendedBy,
      ...r.clippings,
    ]])
    lists.push([`inverse relations of ${id}`, getInverseRelations(ctx, id).flatMap(rel => rel.entries)])
    lists.push([`unlinked mentions of ${id}`, getUnlinkedMentions(ctx, id, 1000, 0).entries])
  }
  for (const tag of db.prepare('SELECT DISTINCT tag FROM block_tags').pluck().all() as string[]) {
    lists.push([`the page of #${tag}`, readTaggedWindow(ctx, tag, 0, 200).rows])
  }
  // The sidebar's rows (R4); Recent's read the activity log, which a test has none of.
  lists.push(['the pinned rows', getPinnedBlocks(ctx)])
  // The Trash's entries, each the row of a trashed block (TV1).
  lists.push(['the Trash', readTrashWindows(ctx, [[0, 1000]])[0]!.rows.map(t => t.entry)])
  const out: string[] = []
  for (const [label, entries] of lists) {
    for (const e of entries) {
      const id = e.block.id
      // A listed row carries its card's state in its facts; `getBlock` carries it for a row with no list.
      const { view: _view, previewOff: _off, ...block } = getBlock(ctx, id)
      const { templateTag: _tag, view: _own, ...carried } = e.block
      const want = {
        block,
        counts: [getRenderingCount(ctx, id), getReferenceCount(ctx, id), isClonePlacement(ctx, e.placement.id)],
        facts: factsRead(ctx, id),
      }
      const got = {
        block: carried,
        counts: [e.placementCount + (e.propValueRefCount ?? 0), e.referenceCount, e.isClone ?? false],
        facts: e.facts,
      }
      if (JSON.stringify(got) !== JSON.stringify(want)) out.push(`${label}, ${id}: ${JSON.stringify(got)}, read ${JSON.stringify(want)}`)
    }
  }
  return out
}

/** Every listed row whose facts differ from the per-block reads. */
function wrongFacts(ctx: Ctx): string[] {
  const parents = db.prepare('SELECT id FROM blocks WHERE id NOT IN (SELECT block_id FROM trash) ORDER BY rowid').pluck().all() as string[]
  const out: string[] = []
  getChildrenOf(ctx, parents).forEach(rows => {
    for (const row of rows) {
      const id = row.block.id
      const want = factsRead(ctx, id)
      seen.add(want.fields)
      if (JSON.stringify(row.facts) !== JSON.stringify(want)) out.push(`${id}: ${JSON.stringify(row.facts)}, read ${JSON.stringify(want)}`)
    }
  })
  return out
}

describe("a row's facts are the reads they replace", () => {
  for (const [name, run] of SCENARIOS) {
    it(name, () => {
      const ctx = ctxOf()
      const check: Check = (label) => {
        const wrong = [...wrongFacts(ctx), ...wrongEntries(ctx)]
        if (wrong.length > 0) expect.fail(`${label}:\n  ${wrong.join('\n  ')}`)
      }
      run(ctx, check)
    })
  }

  it('over a random walk of the writer\'s operations', async () => {
    const ctx = ctxOf()
    const random = seeded(0xfac7)
    const { ops, at, pick } = walkOps(ctx, random)
    for (at.n = 0; at.n < 300; at.n++) {
      if (at.n % 100 === 0) await new Promise(resolve => setImmediate(resolve))
      try {
        pick(ops)()
      } catch {
        // A refused operation changes nothing, or rolls back what it began.
      }
      const wrong = [...wrongFacts(ctx), ...wrongEntries(ctx)]
      if (wrong.length > 0) expect.fail(`step ${at.n}:\n  ${wrong.join('\n  ')}`)
    }
    expect([...seen].sort()).toEqual(['held', 'none', 'shown'])
  }, 120_000)

  it('after a row is stamped with the place it was made in', () => {
    const ctx = ctxOf()
    const place = createBlock(ctx, 'Casa', null, null, 'a0').block.id
    stampMadeAt(ctx, [STEP], place)
    expect(getChildrenOf(ctx, [PROJECT])[0]!.find(r => r.block.id === STEP)?.facts?.madeAt).toBe(place)
    const wrong = [...wrongFacts(ctx), ...wrongEntries(ctx)]
    if (wrong.length > 0) expect.fail(wrong.join('\n  '))
  })

  it("after a row's link card is taken off, and put back", () => {
    const ctx = ctxOf()
    setRowPreview(ctx, STEP, false)
    expect(getChildrenOf(ctx, [PROJECT])[0]!.find(r => r.block.id === STEP)?.facts?.previewOff).toBe(true)
    let wrong = [...wrongFacts(ctx), ...wrongEntries(ctx)]
    if (wrong.length > 0) expect.fail(wrong.join('\n  '))
    setRowPreview(ctx, STEP, true)
    expect(getChildrenOf(ctx, [PROJECT])[0]!.find(r => r.block.id === STEP)?.facts?.previewOff).toBeUndefined()
    wrong = [...wrongFacts(ctx), ...wrongEntries(ctx)]
    if (wrong.length > 0) expect.fail(wrong.join('\n  '))
  })
})

describe("a long list's facts", () => {
  it('come with its first rows in the order its view shows them, and the rest read their own', () => {
    const ctx = ctxOf()
    const list = createBlock(ctx, 'A long list', null, HOME, 'zz').block.id
    let key: string | null = null
    for (let i = 0; i < ROW_FACTS_CAP + 20; i++) {
      key = generateKeyBetween(key, null)
      createBlock(ctx, `row ${String(i).padStart(4, '0')}`, null, list, key)
    }
    setBlockView(ctx, list, { sort: { by: 'text', propertyId: null, desc: true }, groupPropertyId: null, hideDone: false, showFields: null, showPath: false })
    const rows = getChildren(ctx, list)
    expect(rows.length).toBe(ROW_FACTS_CAP + 20)
    // The list keeps your order; its view shows the last row made first.
    const shown = [...rows].sort((a, b) => a.view!.rank - b.view!.rank)
    expect(shown[0]!.block.content).toBe(`row ${String(ROW_FACTS_CAP + 19).padStart(4, '0')}`)
    expect(shown.slice(0, ROW_FACTS_CAP).every(r => r.facts !== undefined)).toBe(true)
    expect(shown.slice(ROW_FACTS_CAP).every(r => r.facts === undefined)).toBe(true)
  })
})
