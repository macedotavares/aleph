// Every effect a local tag has, inside a shared node (backlog #2424): Bea carries a tag on a row of Ana's shared trip
// plan that only her files hold, as one typed in Emacs (#2394). A tag doesn't travel in a shared node until step 1c
// (docs/plans/network-1-people.md), so until then such a tag gives the node's rows nothing (docs/plans/network.md,
// rule 35): each gesture that would bring one of its effects goes through with the effect left out, or is refused in
// the guard's words, and Ana's document and index receive nothing from it. The same effect on a row of Bea's own,
// outside any shared node, still works. The child tag is `child-tags.test.ts`'s (#2409).
//
// The effects checked: the Template's copies (a Template row added, a tag extended), a field's default, the task
// rule and a tick, the text a tag's formula builds, a field filled from the row above on a Tab, the tag's colour and
// icon, a rename, and a row made under the tagged row with every one of them switched on. The tag itself comes off the
// node's row and goes back in her index and files alone (#2428): a replace, a delete, a removal by hand, and each
// one's undo and redo, driven through the window's History as the app drives them. A text step's undo and redo send
// the content kind of the text they write back (#2440): in the node's row holding a link, on her own row, and on a row
// her tag builds.
//
// The relay runs in this process, over a real socket. `Date` is pinned, so both files stamp alike.

import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join as joinPath } from 'node:path'
import {
  HOME_BLOCK_ID,
  PRIVATE_NODE_LABEL,
  SHARED_NOT_YET,
  TEMPLATE_KIND,
  contentKind,
  newBlockId,
  present,
  type OutlineEdit,
  type RelabelReceipt,
  type ReplacedTag,
  type TagBackItem,
  type BareValueRef,
} from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { settleBuilds, stepBuilds } from '../services/built-settle.js'
import { addPropertyValue, rebindPropertyValueRef } from '../services/block-properties.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import type { Ctx } from '../services/context.js'
import { countFieldDefaultFill, fillFieldDefault } from '../services/field-defaults.js'
import { setNodeIcon } from '../services/node-looks.js'
import { applyOutlineEdit } from '../services/outline-edit.js'
import { positionAfterLast } from '../services/positions.js'
import { createPropertyDefinition, updatePropertyDefinition } from '../services/property-definitions.js'
import { restoreLabels, takeRelabelReceipt } from '../services/labels.js'
import { ensureTagContainer, getOrCreateTagBlock } from '../services/tag-blocks.js'
import { setTagChildTag } from '../services/tag-children.js'
import { setTagColor } from '../services/tag-colors.js'
import { addTag, deleteTag, putTagBackOnBlocks, removeTag, removeTagFromBlocks, renameTag } from '../services/tag-edits.js'
import { rebindValuesBare, replaceTag } from '../services/tag-replace.js'
import { setTagExtends } from '../services/tag-extends.js'
import { fieldRowId } from '../services/tag-fields.js'
import { addTagProperty } from '../services/tag-schema.js'
import { setTagTask } from '../services/tag-tasks.js'
import { setTagTextBy } from '../services/tag-text.js'
import { setTaskState } from '../services/task-state.js'
import { restoreBlock, trashBlock } from '../services/trash.js'
import { takeAwayMade } from '../services/take-away.js'
import { liveTagIdOf } from '../services/tag-lineage.js'
import { takeValuesBack } from '../services/value-removal.js'
import { EMPTY_WORKSPACE, FERRY, PACK, TRIP, TRIP_WORKSPACE, documentOf, member, removeRoots, testActor, until, type Member } from './test-support.js'

const WEEKEND = '019b5a10-0000-7000-8000-00000000b041'

const roots: string[] = []
let relay: TestRelay
let members: Member[] = []

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  relay = await startTestRelay()
})

afterEach(async () => {
  for (const one of members) await one.close()
  members = []
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function join(name: 'ana' | 'bea', text: string): Member {
  const actor = name === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')
  const made = member({ actor, relay: relay.address, text, clock: () => Date.now(), roots })
  members.push(made)
  return made
}

interface Pair {
  a: Member
  b: Member
  /** Bea's tag `camping`, by its block's id. */
  camping: string
}

/**
 * Ana with the trip plan shared and Bea joined to it, the plan placed in Bea's outline. Bea carries her tag `camping`
 * on a row of her own, "Weekend away", and on the plan's "Pack the maps", in her index alone, as a load of her file
 * puts a tag she typed in Emacs there.
 */
async function pair(): Promise<Pair> {
  const a = join('ana', TRIP_WORKSPACE)
  const b = join('bea', EMPTY_WORKSPACE)
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  const invited = await a.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await b.service.join(invited.link)).toEqual({ ok: true })
  await until('Bea’s index holds the node', () => b.text(PACK) !== undefined)
  b.place(TRIP)
  await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))

  const camping = getOrCreateTagBlock(b.ctx, 'camping')
  createBlock(b.ctx, 'Weekend away', null, HOME_BLOCK_ID, positionAfterLast(b.db, HOME_BLOCK_ID), { id: WEEKEND })
  addTag(b.ctx, WEEKEND, 'camping')
  b.db.prepare('INSERT INTO block_tags (block_id, tag, created_at) VALUES (?, ?, ?)').run(PACK, 'camping', Date.now())
  return { a, b, camping }
}

/** The rows under `parent` in a member's index, out of the Trash, in order: their text. */
function under(one: Member, parent: string): string[] {
  return one.db
    .prepare(
      `SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id
       WHERE p.parent_id = ? AND p.block_id NOT IN (SELECT block_id FROM trash) ORDER BY p.position, p.rowid`,
    )
    .pluck()
    .all(parent) as string[]
}

const tagsOf = (one: Member, id: string): string[] => one.db.prepare('SELECT tag FROM block_tags WHERE block_id = ? ORDER BY tag').pluck().all(id) as string[]
const taskOf = (one: Member, id: string): unknown => one.db.prepare('SELECT task_state FROM blocks WHERE id = ?').pluck().get(id)
/** The values a member's index holds on `id`, in any field. */
const valuesOn = (one: Member, id: string): string[] =>
  one.db
    .prepare('SELECT v.value FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id WHERE bp.block_id = ? ORDER BY v.position')
    .pluck()
    .all(id) as string[]

/** Both members' documents, once each has sent what it owes: they agree, and are the one `before` names when given. */
async function documentsAgree(a: Member, b: Member, before?: string): Promise<void> {
  b.indexChanged()
  await b.service.idle()
  await a.service.idle()
  expect(documentOf(b, TRIP)).toBe(documentOf(a, TRIP))
  if (before !== undefined) expect(documentOf(a, TRIP)).toBe(before)
}

/** A row added last under `parent`: its id. */
const addRow = (ctx: Ctx, content: string, parent: string): string => createBlock(ctx, content, null, parent, positionAfterLast(ctx.db, parent)).block.id

/** The row Enter makes last under `parent`, as the window sends it: a create op. Its id. */
function enterUnder(ctx: Ctx, parent: string, content: string): string {
  const blockId = newBlockId()
  applyOutlineEdit(ctx, {
    ops: [
      {
        kind: 'create',
        blockId,
        placementId: randomUUID(),
        parentId: parent,
        position: positionAfterLast(ctx.db, parent),
        content,
        at: Date.now(),
        task: null,
      },
    ],
  })
  return blockId
}

/** A Tab of `blockId` under `parent`, last, as the window sends it: a move with its fill token. */
function tabUnder(ctx: Ctx, blockId: string, parent: string): void {
  const from = ctx.db.prepare('SELECT id, parent_id AS parentId, position FROM placements WHERE block_id = ? LIMIT 1').get(blockId) as {
    id: string
    parentId: string | null
    position: string
  }
  applyOutlineEdit(ctx, {
    ops: [
      {
        kind: 'move',
        placementId: from.id,
        blockId,
        from: { parentId: from.parentId, position: from.position },
        to: { parentId: parent, position: positionAfterLast(ctx.db, parent) },
        fill: randomUUID(),
      },
    ],
  })
}

/** The heading line of the row whose text is `text` in org text, leaving out a placement line (a link alone). */
const headingOf = (org: string, text: string): string | undefined =>
  org.split('\n').find((line) => /^\*+ /.test(line) && line.includes(text) && !/^\*+ \[\[id:[^\]]+\](\[[^\]]*\])?\]$/.test(line))

/** The text of every org file in a member's workspace folder, one after another. */
const filesOf = (one: Member): string =>
  (readdirSync(one.folder, { recursive: true }) as string[])
    .filter((name) => name.endsWith('.org'))
    .map((name) => readFileSync(joinPath(one.folder, name), 'utf8'))
    .join('\n')

/** Every build the log holds, settled. */
function buildAll(ctx: Ctx): void {
  settleBuilds(ctx.db)
  while (stepBuilds(ctx.db, Infinity).more) {
    // why: each step settles its share; the loop runs until none is left.
  }
}

describe('a local tag on a row of a shared node gives the node’s rows nothing', () => {
  it('a Template row added to the tag is copied under her own row alone', async () => {
    const { a, b, camping } = await pair()
    const before = documentOf(a, TRIP)
    addRow(b.ctx, 'Tent pegs', ensureTagContainer(b.ctx, camping, TEMPLATE_KIND, Date.now()))
    expect(under(b, WEEKEND)).toEqual(['Tent pegs'])
    expect(under(b, PACK)).toEqual(['The harbour map'])
    await documentsAgree(a, b, before)
    expect(under(a, PACK)).toEqual(['The harbour map'])
  }, 60_000)

  it('a tag she makes the tag extend gives its Template to her own row alone', async () => {
    const { a, b, camping } = await pair()
    const before = documentOf(a, TRIP)
    const outing = getOrCreateTagBlock(b.ctx, 'outing')
    addRow(b.ctx, 'Check the weather', ensureTagContainer(b.ctx, outing, TEMPLATE_KIND, Date.now()))
    setTagExtends(b.ctx, camping, ['outing'])
    expect(under(b, WEEKEND)).toEqual(['Check the weather'])
    expect(under(b, PACK)).toEqual(['The harbour map'])
    await documentsAgree(a, b, before)
  }, 60_000)

  it('a default set on the tag’s field fills her own row alone', async () => {
    const { a, b } = await pair()
    const before = documentOf(a, TRIP)
    const nights = createPropertyDefinition(b.ctx, 'Nights', 'number', false)
    addTagProperty(b.ctx, 'camping', nights.id)
    updatePropertyDefinition(b.ctx, nights.id, { defaultValue: '2' })
    expect(countFieldDefaultFill(b.ctx, nights.id)).toBe(1)
    expect(fillFieldDefault(b.ctx, nights.id)).toHaveLength(1)
    expect(valuesOn(b, WEEKEND)).toHaveLength(1)
    expect(valuesOn(b, PACK)).toEqual([])
    expect(valuesOn(a, PACK)).toEqual([])
    await documentsAgree(a, b, before)
  }, 60_000)

  it('the task rule gives her own row its box alone, and a tick on the node’s row is refused in the guard’s words', async () => {
    const { a, b, camping } = await pair()
    const before = documentOf(a, TRIP)
    setTagTask(b.ctx, camping, { mode: 'on', fieldId: null, doneId: null, todoId: null })
    expect([taskOf(b, WEEKEND), taskOf(b, PACK)]).toEqual(['todo', null])
    expect(() => setTaskState(b.ctx, PACK, 'done')).toThrow(SHARED_NOT_YET)
    expect(taskOf(b, PACK)).toBeNull()
    expect(taskOf(a, PACK)).toBeNull()
    setTaskState(b.ctx, WEEKEND, 'done')
    expect(taskOf(b, WEEKEND)).toBe('done')
    await documentsAgree(a, b, before)
  }, 60_000)

  it('the text the tag’s formula builds is her own row’s alone, and an edit of the node’s row travels as typed', async () => {
    const { a, b, camping } = await pair()
    const before = documentOf(a, TRIP)
    const formula = setTagTextBy(b.ctx, camping, 'formula')
    updateBlock(b.ctx, present(formula).block.id, '="Camp: " & THIS', null)
    buildAll(b.ctx)
    expect(b.text(WEEKEND)).toBe('Camp: Weekend away')
    expect(b.text(PACK)).toBe('Pack the maps')
    await documentsAgree(a, b, before)
    expect(a.text(PACK)).toBe('Pack the maps')

    updateBlock(b.ctx, PACK, 'Pack the paper maps', null)
    buildAll(b.ctx)
    expect(b.text(PACK)).toBe('Pack the paper maps')
    await until('Ana’s index holds Bea’s text', () => a.text(PACK) === 'Pack the paper maps')
    await documentsAgree(a, b)
  }, 60_000)

  it('a Tab of the node’s row under a row its field takes goes through, filling nothing, and fills her own row', async () => {
    const { a, b } = await pair()
    const part = createPropertyDefinition(b.ctx, 'Part of', 'free', true)
    addTagProperty(b.ctx, 'camping', part.id)
    updatePropertyDefinition(b.ctx, part.id, { fromParent: true })
    // A row of hers names the ferry and the lake as its Part of, so each is a value the field takes.
    const lake = addRow(b.ctx, 'The lake', HOME_BLOCK_ID)
    const holder = addRow(b.ctx, 'Last summer', HOME_BLOCK_ID)
    const field = { id: fieldRowId(holder, part.id), blockId: holder, propertyId: part.id }
    addPropertyValue(b.ctx, field, 'Book the ferry', FERRY)
    addPropertyValue(b.ctx, field, 'The lake', lake)

    tabUnder(b.ctx, PACK, FERRY)
    expect(under(b, FERRY)).toEqual(['Pack the maps'])
    expect(valuesOn(b, PACK)).toEqual([])
    await until('Ana’s index has the row under the ferry', () => under(a, FERRY).length === 1)
    expect(valuesOn(a, PACK)).toEqual([])
    await documentsAgree(a, b)

    tabUnder(b.ctx, WEEKEND, lake)
    expect(
      b.db
        .prepare('SELECT v.ref_block_id FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id WHERE bp.block_id = ?')
        .pluck()
        .all(WEEKEND),
    ).toEqual([lake])
  }, 60_000)

  it('the tag’s colour and icon change nothing in the node', async () => {
    const { a, b, camping } = await pair()
    const before = documentOf(a, TRIP)
    setTagColor(b.ctx, camping, 'green')
    setNodeIcon(b.ctx, camping, '⛺')
    await documentsAgree(a, b, before)
    expect(under(b, PACK)).toEqual(['The harbour map'])
  }, 60_000)

  it('a rename of the tag renames it on the node’s row in her index alone', async () => {
    const { a, b } = await pair()
    const before = documentOf(a, TRIP)
    renameTag(b.ctx, 'camping', 'outdoors')
    expect(tagsOf(b, PACK)).toEqual(['outdoors'])
    expect(tagsOf(b, WEEKEND)).toEqual(['outdoors'])
    expect(tagsOf(a, PACK)).toEqual([])
    await documentsAgree(a, b, before)
  }, 60_000)

  it('a row made under the node’s row takes none of it, with every effect switched on, and one under her own row takes them', async () => {
    const { a, b, camping } = await pair()
    addRow(b.ctx, 'Tent pegs', ensureTagContainer(b.ctx, camping, TEMPLATE_KIND, Date.now()))
    const nights = createPropertyDefinition(b.ctx, 'Nights', 'number', false)
    addTagProperty(b.ctx, 'camping', nights.id)
    updatePropertyDefinition(b.ctx, nights.id, { defaultValue: '2' })
    setTagTask(b.ctx, camping, { mode: 'on', fieldId: null, doneId: null, todoId: null })
    setTagChildTag(b.ctx, camping, camping)
    const made = enterUnder(b.ctx, PACK, 'Fold the chart')
    buildAll(b.ctx)
    expect(under(b, PACK)).toEqual(['The harbour map', 'Fold the chart'])
    expect([tagsOf(b, made), valuesOn(b, made), taskOf(b, made), under(b, made)]).toEqual([[], [], null, []])
    await until('Ana’s index holds Bea’s row', () => a.text(made) === 'Fold the chart')
    expect([tagsOf(a, made), valuesOn(a, made), taskOf(a, made), under(a, made)]).toEqual([[], [], null, []])
    await documentsAgree(a, b)

    const own = enterUnder(b.ctx, WEEKEND, 'Pack the stove')
    expect(tagsOf(b, own)).toEqual(['camping'])
    expect(taskOf(b, own)).toBe('todo')
    expect(under(b, own)).toEqual(['Tent pegs'])
  }, 60_000)
})

/** What the window's History gives these cases: its store, the helpers that record a tag's delete and replace, and its recording data service (`src/services/history`). */
interface WindowHistory {
  undo: () => Promise<void>
  redo: () => Promise<void>
  recordDeleteTag: (tag: string) => Promise<void>
  recordReplaceTag: (old: string, next: string) => Promise<ReplacedTag>
  /** A text the main process wrote, recorded as the window records one: a step of its own, the row's kind on both sides. */
  recordText: (blockId: string, before: string, after: string) => void
  /** A tag added and taken off by hand, as the window's recording service sends and records each. */
  recorded: { addTag: (blockId: string, tag: string) => Promise<unknown>; removeTag: (blockId: string, tag: string) => Promise<unknown> }
  /** Each call a service refused, or that no answer here knows: the History passes over a call that throws. */
  refused: string[]
}

/** The renderer's modules, by a path the main process's typecheck doesn't follow, since it types no page. */
const RENDERER = '../../../src/services/history/'

/**
 * The window's History, its data service answered by `one`'s services as the main process answers the window's calls
 * (`ipc/registry.ts`), so each undo and redo sends what the app's would.
 */
async function windowOf(one: Member): Promise<WindowHistory> {
  const { ctx } = one
  const answers: Record<string, (...args: never[]) => unknown> = {
    addTag: (blockId: string, tag: string) => addTag(ctx, blockId, tag),
    removeTag: (blockId: string, tag: string) => removeTag(ctx, blockId, tag),
    putTagBackOnBlocks: (tag: string, items: TagBackItem[]) => {
      putTagBackOnBlocks(ctx, tag, items)
    },
    removeTagFromBlocks: (tag: string, blockIds: string[]) => removeTagFromBlocks(ctx, tag, blockIds),
    deleteTag: (tag: string) => deleteTag(ctx, tag),
    replaceTag: (old: string, next: string) => replaceTag(ctx, old, next),
    rebindValuesBare: (items: BareValueRef[]) => {
      rebindValuesBare(ctx, items)
    },
    restoreBlock: (blockId: string) => restoreBlock(ctx, blockId),
    trashBlock: (blockId: string) => {
      trashBlock(ctx, blockId)
    },
    takeValuesBack: (valueIds: string[]) => {
      takeValuesBack(ctx, valueIds)
    },
    takeAwayMade: (blockId: string) => takeAwayMade(ctx, blockId),
    applyOutlineEdit: (edit: OutlineEdit) => applyOutlineEdit(ctx, edit),
    // The window's text write, as `ipc.ts` sends it and `ipc/registry.ts` answers it.
    updateBlock: (
      id: string,
      content: string,
      blockType: string | null,
      opts: { labelsLater?: boolean; keepLabels?: boolean; origin?: { after: string | null } } = {},
    ) =>
      updateBlock(ctx, id, content, blockType, {
        labels: opts.labelsLater === true ? 'later' : opts.keepLabels === true ? 'keep' : 'now',
        ...(opts.origin !== undefined ? { origin: opts.origin.after } : {}),
      }),
    takeRelabelReceipt: (id: string) => takeRelabelReceipt(ctx.db, id),
    restoreLabels: (receipt: RelabelReceipt) => {
      restoreLabels(ctx, receipt)
    },
    rebindPropertyValueRef: (valueId: string, refBlockId: string, label: string) => rebindPropertyValueRef(ctx, valueId, refBlockId, label),
    recordActivityEvent: () => undefined,
  }
  const refused: string[] = []
  const service = new Proxy(
    {},
    {
      get(_, prop) {
        const name = String(prop)
        return (...args: never[]) => {
          const answer = answers[name]
          if (answer === undefined) {
            refused.push(`${name}: no answer here`)
            return Promise.reject(new Error(`${name}: no answer here`))
          }
          try {
            return Promise.resolve(answer(...args))
          } catch (e) {
            refused.push(`${name}: ${e instanceof Error ? e.message : String(e)}`)
            return Promise.reject(e)
          }
        }
      },
    },
  )
  // A window with no row on screen: the History's writes to the page find nothing to write to.
  const nothing = (): undefined => undefined
  vi.stubGlobal('document', {
    activeElement: null,
    addEventListener: nothing,
    removeEventListener: nothing,
    querySelector: () => null,
    querySelectorAll: () => [],
  })
  vi.stubGlobal(
    'HTMLElement',
    class {
      readonly dataset: Record<string, string> = {}
    },
  )
  const { historyStore } = await vi.importActual<{
    historyStore: {
      clear: () => void
      setRawService: (svc: object) => void
      undo: () => Promise<void>
      redo: () => Promise<void>
      run: (cmd: { kind: 'updateBlock'; blockId: string; before: string; after: string; beforeKind: null; afterKind: null }) => void
    }
  }>(`${RENDERER}history-store.js`)
  const record = await vi.importActual<Pick<WindowHistory, 'recordDeleteTag' | 'recordReplaceTag'> & { setRawForRecord: (svc: object) => void }>(
    `${RENDERER}record.js`,
  )
  const { RecordedLocalDataService } = await vi.importActual<{ RecordedLocalDataService: new (svc: object) => WindowHistory['recorded'] }>(
    `${RENDERER}recorded-data-service.js`,
  )
  historyStore.clear()
  historyStore.setRawService(service)
  record.setRawForRecord(service)
  return {
    undo: () => historyStore.undo(),
    redo: () => historyStore.redo(),
    recordDeleteTag: record.recordDeleteTag,
    recordReplaceTag: record.recordReplaceTag,
    recordText: (blockId, before, after) => {
      historyStore.run({ kind: 'updateBlock', blockId, before, after, beforeKind: null, afterKind: null })
    },
    recorded: new RecordedLocalDataService(service),
    refused,
  }
}

/** `camping` and `errand` on her own row and on the node's row, in her index: each list of tags. */
const bothRows = (b: Member): string[][] => [tagsOf(b, WEEKEND), tagsOf(b, PACK)]

/** The tags the heading of the node's row and of her own row end with, in her files. */
function inFiles(b: Member): string[] {
  b.saveFiles()
  const end = (line: string | undefined): string => /(:[\w-]+)+:$/.exec(line ?? '')?.[0] ?? ''
  return [end(headingOf(filesOf(b), 'Weekend away')), end(headingOf(b.sharedFile(TRIP), 'Pack the maps'))]
}

describe('a local tag on a row of a shared node comes off and goes back in her index alone, through the window’s History', () => {
  it('a replace moves its name on both rows, its undo moves it back and its redo moves it again', async () => {
    const { a, b } = await pair()
    const before = documentOf(a, TRIP)
    const win = await windowOf(b)
    await win.recordReplaceTag('camping', 'errand')
    expect(bothRows(b)).toEqual([['errand'], ['errand']])
    expect(inFiles(b)).toEqual([':errand:', ':errand:'])
    await documentsAgree(a, b, before)

    await win.undo()
    expect(bothRows(b)).toEqual([['camping'], ['camping']])
    expect(inFiles(b)).toEqual([':camping:', ':camping:'])
    await documentsAgree(a, b, before)

    await win.redo()
    expect(bothRows(b)).toEqual([['errand'], ['errand']])
    expect(inFiles(b)).toEqual([':errand:', ':errand:'])
    expect(tagsOf(a, PACK)).toEqual([])
    await documentsAgree(a, b, before)
    expect(win.refused).toEqual([])
  }, 60_000)

  it('a delete of the tag on both rows is undone and redone on both', async () => {
    const { a, b } = await pair()
    const before = documentOf(a, TRIP)
    const win = await windowOf(b)
    await win.recordDeleteTag('camping')
    expect(bothRows(b)).toEqual([[], []])
    await documentsAgree(a, b, before)
    await win.undo()
    expect(bothRows(b)).toEqual([['camping'], ['camping']])
    expect(inFiles(b)).toEqual([':camping:', ':camping:'])
    await win.redo()
    expect(bothRows(b)).toEqual([[], []])
    expect(inFiles(b)).toEqual(['', ''])
    expect(tagsOf(a, PACK)).toEqual([])
    await documentsAgree(a, b, before)
    expect(win.refused).toEqual([])
  }, 60_000)

  it('a delete of the tag whose one row is the node’s is undone and redone there', async () => {
    const { a, b } = await pair()
    removeTag(b.ctx, WEEKEND, 'camping')
    const before = documentOf(a, TRIP)
    const win = await windowOf(b)
    await win.recordDeleteTag('camping')
    expect(tagsOf(b, PACK)).toEqual([])
    await win.undo()
    expect(tagsOf(b, PACK)).toEqual(['camping'])
    expect(inFiles(b)).toEqual(['', ':camping:'])
    await win.redo()
    expect(tagsOf(b, PACK)).toEqual([])
    expect(tagsOf(a, PACK)).toEqual([])
    await documentsAgree(a, b, before)
    expect(win.refused).toEqual([])
  }, 60_000)

  it('the tag taken off the node’s row by hand comes off bare, and its undo puts it back; a new tag there is still refused', async () => {
    const { a, b } = await pair()
    const before = documentOf(a, TRIP)
    const win = await windowOf(b)
    expect(await win.recorded.removeTag(PACK, 'camping')).toEqual([])
    expect(bothRows(b)).toEqual([['camping'], []])
    expect(inFiles(b)).toEqual([':camping:', ''])
    await documentsAgree(a, b, before)
    await win.undo()
    expect(bothRows(b)).toEqual([['camping'], ['camping']])
    expect(inFiles(b)).toEqual([':camping:', ':camping:'])
    await documentsAgree(a, b, before)
    expect(win.refused).toEqual([])

    await expect(win.recorded.addTag(PACK, 'errand')).rejects.toThrow(SHARED_NOT_YET)
    expect(tagsOf(b, PACK)).toEqual(['camping'])
    await documentsAgree(a, b, before)
  }, 60_000)

  it('a replace moves a value on the node’s row bare, and a link to the tag in its text follows as the node’s id alone', async () => {
    const { a, b, camping } = await pair()
    // A value on the node's row that points at the tag, as an Emacs edit can make one, in her index alone.
    const at = Date.now()
    b.db
      .prepare(
        "INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) VALUES ('f-pack', ?, 'Kind', '', 'adhoc', NULL, ?, ?)",
      )
      .run(PACK, at, at)
    b.db
      .prepare(
        "INSERT INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at) VALUES ('v-pack', 'f-pack', 'camping', ?, 0, ?, ?)",
      )
      .run(camping, at, at)
    updateBlock(b.ctx, PACK, `Pack the maps for [[id:${camping}][camping]]`, null)
    await until('Ana’s index holds the link', () => a.text(PACK)?.includes(camping) === true)
    await documentsAgree(a, b)
    const seen = a.text(PACK)
    const win = await windowOf(b)

    const replaced = await win.recordReplaceTag('camping', 'errand')
    const errand = present(liveTagIdOf(b.db, 'errand'))
    expect(b.db.prepare('SELECT ref_block_id FROM block_property_values WHERE id = ?').pluck().get('v-pack')).toBe(errand)
    expect(b.text(PACK)).toBe(`Pack the maps for [[id:${errand}][errand]]`)
    expect(replaced.values).toEqual([])
    await until('Ana’s index holds the new id', () => a.text(PACK)?.includes(errand) === true)
    await documentsAgree(a, b)
    // Ana holds neither tag: the link reads as a private node before and after, and only its id moved.
    expect(seen).toBe(`Pack the maps for [[id:${camping}][${PRIVATE_NODE_LABEL}]]`)
    expect(a.text(PACK)).toBe(`Pack the maps for [[id:${errand}][${PRIVATE_NODE_LABEL}]]`)
    expect(valuesOn(a, PACK)).toEqual([])

    // The undo puts the link back on the old tag in her index, and Ana's text takes the old id again (#2440).
    await win.undo()
    expect(b.text(PACK)).toBe(`Pack the maps for [[id:${camping}][camping]]`)
    expect(b.db.prepare('SELECT ref_block_id FROM block_property_values WHERE id = ?').pluck().get('v-pack')).toBe(camping)
    await until('Ana’s index holds the old id', () => a.text(PACK) === seen)
    await documentsAgree(a, b)
    await win.redo()
    expect(b.text(PACK)).toBe(`Pack the maps for [[id:${errand}][errand]]`)
    expect(b.db.prepare('SELECT ref_block_id FROM block_property_values WHERE id = ?').pluck().get('v-pack')).toBe(errand)
    await until('Ana’s index holds the new id again', () => a.text(PACK)?.includes(errand) === true)
    await documentsAgree(a, b)
    expect(win.refused).toEqual([])
  }, 60_000)

  it('a replace’s undo puts a value it moved bare on the node’s row back on the old tag, and its redo moves it again (#2441)', async () => {
    const { a, b, camping } = await pair()
    // A value on the node's row that points at the tag, as an Emacs edit can make one, in her index alone.
    const at = Date.now()
    b.db
      .prepare(
        "INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) VALUES ('f-pack', ?, 'Kind', '', 'adhoc', NULL, ?, ?)",
      )
      .run(PACK, at, at)
    b.db
      .prepare(
        "INSERT INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at) VALUES ('v-pack', 'f-pack', 'camping', ?, 0, ?, ?)",
      )
      .run(camping, at, at)
    const before = documentOf(a, TRIP)
    const win = await windowOf(b)
    // The value's target and the label it reads: a label stored empty follows its node's name (EA15b part 2).
    const value = (): unknown =>
      b.db
        .prepare(
          "SELECT v.ref_block_id AS ref, CASE WHEN v.value = '' THEN n.content ELSE v.value END AS label FROM block_property_values v LEFT JOIN blocks n ON n.id = v.ref_block_id WHERE v.id = ?",
        )
        .get('v-pack')

    // The label as stored: empty once it follows the tag's name.
    const stored = b.db.prepare('SELECT value FROM block_property_values WHERE id = ?').pluck().get('v-pack')
    expect(value()).toEqual({ ref: camping, label: 'camping' })

    const replaced = await win.recordReplaceTag('camping', 'errand')
    const errand = present(liveTagIdOf(b.db, 'errand'))
    expect(value()).toEqual({ ref: errand, label: 'errand' })
    expect(replaced.values).toEqual([])
    expect(replaced.valuesNamed).toEqual([{ valueId: 'v-pack', oldRefBlockId: camping, oldLabel: stored, newRefBlockId: errand, newLabel: 'errand' }])
    for (let round = 0; round < 2; round++) {
      await win.undo()
      expect(value()).toEqual({ ref: camping, label: 'camping' })
      expect(bothRows(b)).toEqual([['camping'], ['camping']])
      await documentsAgree(a, b, before)
      await win.redo()
      expect(value()).toEqual({ ref: errand, label: 'errand' })
      expect(bothRows(b)).toEqual([['errand'], ['errand']])
      await documentsAgree(a, b, before)
    }
    expect(valuesOn(a, PACK)).toEqual([])
    expect(tagsOf(a, PACK)).toEqual([])
    expect(win.refused).toEqual([])
  }, 60_000)
})

/** A row's `blocks.type` in a member's index, beside the content kind its text holds: the two the index keeps equal. */
function kindOf(one: Member, id: string): [unknown, unknown] {
  const row = one.db.prepare('SELECT content, kind, type FROM blocks WHERE id = ?').get(id) as { content: string; kind: string | null; type: string | null }
  return [row.type, contentKind(row.content, row.kind)]
}

/** Bea alone, with her own row "Weekend away" under Home carrying her tag `camping`: the tag's block id. */
function beaAlone(): { b: Member; camping: string } {
  const b = join('bea', EMPTY_WORKSPACE)
  const camping = getOrCreateTagBlock(b.ctx, 'camping')
  createBlock(b.ctx, 'Weekend away', null, HOME_BLOCK_ID, positionAfterLast(b.db, HOME_BLOCK_ID), { id: WEEKEND })
  addTag(b.ctx, WEEKEND, 'camping')
  return { b, camping }
}

describe('a text step’s undo and redo send the content kind of the text they write back (#2440)', () => {
  it('in a shared row holding a link, a text edit is undone and redone, and Ana’s document takes both', async () => {
    const { a, b } = await pair()
    updateBlock(b.ctx, PACK, `Pack the maps for [[id:${FERRY}][Book the ferry]]`, null)
    const linked = present(b.text(PACK))
    await until('Ana’s index holds the link', () => a.text(PACK) === linked)
    await documentsAgree(a, b)
    const win = await windowOf(b)

    const edited = linked.replace('the maps', 'the paper maps')
    updateBlock(b.ctx, PACK, edited, contentKind(edited, null))
    win.recordText(PACK, linked, edited)
    await until('Ana’s index holds the edit', () => a.text(PACK) === edited)

    await win.undo()
    expect(b.text(PACK)).toBe(linked)
    await until('Ana’s index takes the undo', () => a.text(PACK) === linked)
    await documentsAgree(a, b)
    await win.redo()
    expect(b.text(PACK)).toBe(edited)
    await until('Ana’s index takes the redo', () => a.text(PACK) === edited)
    await documentsAgree(a, b)
    expect(win.refused).toEqual([])
  }, 60_000)

  it('on her own row, the undo and redo of a text holding a link leave the row’s type as its text’s', async () => {
    const { b } = beaAlone()
    const linked = 'Weekend away, see [[https://example.org][the campsite]]'
    updateBlock(b.ctx, WEEKEND, linked, contentKind(linked, null))
    updateBlock(b.ctx, WEEKEND, 'Weekend away', null)
    const win = await windowOf(b)
    win.recordText(WEEKEND, linked, 'Weekend away')

    await win.undo()
    expect(b.text(WEEKEND)).toBe(linked)
    expect(kindOf(b, WEEKEND)).toEqual(['link', 'link'])
    await win.redo()
    expect(kindOf(b, WEEKEND)).toEqual([null, null])
    expect(win.refused).toEqual([])
  }, 60_000)

  it('on a row her tag builds, the undo and redo of its typed text leave the row’s type as its text’s', async () => {
    const { b, camping } = beaAlone()
    const formula = setTagTextBy(b.ctx, camping, 'formula')
    updateBlock(b.ctx, present(formula).block.id, '=THIS', null)
    buildAll(b.ctx)
    // The typed text holds a link and a number by turns: the build gives the text, and the type is the text's.
    updateBlock(b.ctx, WEEKEND, '2026', contentKind('2026', null))
    buildAll(b.ctx)
    expect(b.text(WEEKEND)).toBe('2026')
    const linked = 'Weekend away, see [[https://example.org][the campsite]]'
    updateBlock(b.ctx, WEEKEND, linked, contentKind(linked, null))
    buildAll(b.ctx)
    expect(kindOf(b, WEEKEND)).toEqual([null, null])
    const win = await windowOf(b)
    win.recordText(WEEKEND, '2026', linked)

    await win.undo()
    expect(kindOf(b, WEEKEND)).toEqual([null, null])
    buildAll(b.ctx)
    expect(b.text(WEEKEND)).toBe('2026')
    expect(kindOf(b, WEEKEND)).toEqual(['number', 'number'])
    await win.redo()
    expect(kindOf(b, WEEKEND)).toEqual(['number', 'number'])
    buildAll(b.ctx)
    expect(kindOf(b, WEEKEND)).toEqual([null, null])
    expect(win.refused).toEqual([])
  }, 60_000)
})
