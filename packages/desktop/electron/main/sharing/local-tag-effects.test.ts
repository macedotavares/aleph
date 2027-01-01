// Every effect a local tag has, inside a shared node (backlog #2424): Bea carries a tag on a row of Ana's shared trip
// plan that only her files hold, as one typed in Emacs (#2394). A tag doesn't travel in a shared node until step 1c
// (docs/plans/network-1-people.md), so until then such a tag gives the node's rows nothing (docs/plans/network.md,
// rule 35): each gesture that would bring one of its effects goes through with the effect left out, or is refused in
// the guard's words, and Ana's document and index receive nothing from it. The same effect on a row of Bea's own,
// outside any shared node, still works. The child tag is `child-tags.test.ts`'s (#2409).
//
// The effects checked: the Template's copies (a Template row added, a tag extended), a field's default, the task
// rule and a tick, the text a tag's formula builds, a field filled from the row above on a Tab, the tag's colour and
// icon, a rename, a replace and its undo, and a row made under the tagged row with every one of them switched on.
//
// The relay runs in this process, over a real socket. `Date` is pinned, so both files stamp alike.

import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join as joinPath } from 'node:path'
import { HOME_BLOCK_ID, SHARED_NOT_YET, TEMPLATE_KIND, newBlockId, present } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { settleBuilds, stepBuilds } from '../services/built-settle.js'
import { addPropertyValue } from '../services/block-properties.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import type { Ctx } from '../services/context.js'
import { countFieldDefaultFill, fillFieldDefault } from '../services/field-defaults.js'
import { setNodeIcon } from '../services/node-looks.js'
import { applyOutlineEdit } from '../services/outline-edit.js'
import { positionAfterLast } from '../services/positions.js'
import { createPropertyDefinition, updatePropertyDefinition } from '../services/property-definitions.js'
import { ensureTagContainer, getOrCreateTagBlock } from '../services/tag-blocks.js'
import { setTagChildTag } from '../services/tag-children.js'
import { setTagColor } from '../services/tag-colors.js'
import { addTag, putTagBackOnBlocks, removeTag, renameTag } from '../services/tag-edits.js'
import { replaceTag } from '../services/tag-replace.js'
import { setTagExtends } from '../services/tag-extends.js'
import { fieldRowId } from '../services/tag-fields.js'
import { addTagProperty } from '../services/tag-schema.js'
import { setTagTask } from '../services/tag-tasks.js'
import { setTagTextBy } from '../services/tag-text.js'
import { setTaskState } from '../services/task-state.js'
import { restoreBlock } from '../services/trash.js'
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

  it('a replace of the tag by another moves its name on the node’s row in her index alone, and its undo moves it back', async () => {
    const { a, b, camping } = await pair()
    const before = documentOf(a, TRIP)
    const replaced = replaceTag(b.ctx, 'camping', 'errand')
    expect([tagsOf(b, PACK), tagsOf(b, WEEKEND), tagsOf(a, PACK)]).toEqual([['errand'], ['errand'], []])
    b.saveFiles()
    expect(headingOf(b.sharedFile(TRIP), 'Pack the maps')).toMatch(/:errand:$/)
    expect(headingOf(filesOf(b), 'Weekend away')).toMatch(/:errand:$/)
    await documentsAgree(a, b, before)

    // The undo, as the window runs the replace's one step back (`recordReplaceTag`): the old tag and its carriers
    // first, through the delete's undo, then the new tag off the rows that took it.
    restoreBlock(b.ctx, camping)
    putTagBackOnBlocks(
      b.ctx,
      'camping',
      replaced.deleted.carriers.map((blockId) => ({ blockId })),
    )
    for (const { blockId } of [...replaced.added].reverse()) removeTag(b.ctx, blockId, 'errand')
    expect([tagsOf(b, PACK), tagsOf(b, WEEKEND), tagsOf(a, PACK)]).toEqual([['camping'], ['camping'], []])
    b.saveFiles()
    expect(headingOf(b.sharedFile(TRIP), 'Pack the maps')).toMatch(/:camping:$/)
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
