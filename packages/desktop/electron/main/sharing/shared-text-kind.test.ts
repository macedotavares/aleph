// A shared row's text may hold a link, a date or a number, as typing gives it one (backlog #2457): the gestures that
// write a shared row's text through the main process go through when the row holds a link, and Ana gets what Bea did.
// Each case is driven as the window sends it: Enter in the middle of the row, a paste of lines at its end, a Backspace
// that joins two rows, a file's link added to the row and that edit's undo and redo through the window's History, and
// a text op of an outline edit alone, as a connection sends one, and a web link's label edited and the link removed as
// the window writes each, with no type.
//
// The relay runs in this process, over a real socket. `Date` is pinned, so both files stamp alike.

import { randomUUID } from 'node:crypto'
import { generateKeyBetween, newBlockId, type CreateOp, type OutlineEdit, type RelabelReceipt } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { updateBlock } from '../services/block-edits.js'
import { getBlock } from '../services/block-reads.js'
import { restoreLabels, takeRelabelReceipt } from '../services/labels.js'
import { applyOutlineEdit } from '../services/outline-edit.js'
import { positionAfterLast } from '../services/positions.js'
import { EMPTY_WORKSPACE, FERRY, MAPS, PACK, TRIP, TRIP_WORKSPACE, documentOf, member, removeRoots, testActor, until, type Member } from './test-support.js'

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

/** "Pack the maps" with a link to the row above it in its text: the row the cases write in. */
const LINKED = `Pack [[id:${FERRY}][Book the ferry]] and the tent`

/**
 * Ana with the trip plan shared and Bea joined to it, the plan placed in Bea's outline. Before it is shared, Ana gives
 * each row in `texts` its text, as she typed it.
 */
async function pair(texts: Record<string, string>): Promise<{ a: Member; b: Member }> {
  const a = join('ana', TRIP_WORKSPACE)
  const b = join('bea', EMPTY_WORKSPACE)
  for (const [id, text] of Object.entries(texts)) updateBlock(a.ctx, id, text, null)
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  const invited = await a.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await b.service.join(invited.link)).toEqual({ ok: true })
  await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
  b.place(TRIP)
  await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))
  for (const [id, text] of Object.entries(texts)) expect(b.text(id)).toBe(text)
  return { a, b }
}

/** The rows under `parent` in a member's index, out of the Trash, in order: their text. */
const under = (one: Member, parent: string): string[] =>
  one.db
    .prepare(
      `SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id
       WHERE p.parent_id = ? AND p.block_id NOT IN (SELECT block_id FROM trash) ORDER BY p.position, p.rowid`,
    )
    .pluck()
    .all(parent) as string[]

const placeOf = (one: Member, block: string): string => one.db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(block) as string

/** Both members' documents, once each has sent what it owes, agree. */
async function documentsAgree(a: Member, b: Member): Promise<void> {
  b.indexChanged()
  await b.service.idle()
  await a.service.idle()
  expect(documentOf(b, TRIP)).toBe(documentOf(a, TRIP))
}

/** Bea's edit, as the window sends it at the key (`apply_outline_edit`), and her index told its rows changed. */
function send(b: Member, edit: OutlineEdit): void {
  applyOutlineEdit(b.ctx, edit)
  b.indexChanged()
}

/** The renderer's modules, by a path the main process's typecheck doesn't follow, since it types no page. */
const RENDERER = '../../../src/services/history/'

/** The window's History over `one`'s services: its store, and its recording data service's text write. */
interface WindowHistory {
  undo: () => Promise<void>
  redo: () => Promise<void>
  /** A text write through the window's recording data service, as `useFileDrop` sends one. */
  updateBlock: (id: string, content: string, blockType: string | null) => Promise<unknown>
  /** Each call a service refused: the History passes over a call that throws. */
  refused: string[]
}

/** The window's History, its data service answered by `one`'s services as the main process answers the window's calls (`ipc/registry.ts`). */
async function windowOf(one: Member): Promise<WindowHistory> {
  const { ctx } = one
  const answers: Record<string, (...args: never[]) => unknown> = {
    getBlock: (id: string) => getBlock(ctx, id),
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
          if (answer === undefined) return Promise.reject(new Error(`${name}: no answer here`))
          try {
            const answered = answer(...args)
            one.indexChanged()
            return Promise.resolve(answered)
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
    historyStore: { clear: () => void; setRawService: (svc: object) => void; undo: () => Promise<void>; redo: () => Promise<void> }
  }>(`${RENDERER}history-store.js`)
  const { RecordedLocalDataService } = await vi.importActual<{
    RecordedLocalDataService: new (svc: object) => Pick<WindowHistory, 'updateBlock'>
  }>(`${RENDERER}recorded-data-service.js`)
  historyStore.clear()
  historyStore.setRawService(service)
  const recorded = new RecordedLocalDataService(service)
  return {
    undo: () => historyStore.undo(),
    redo: () => historyStore.redo(),
    updateBlock: (id, content, blockType) => recorded.updateBlock(id, content, blockType),
    refused,
  }
}

describe('a shared row whose text holds a link takes the gestures that write its text (#2457)', () => {
  it('Enter in the middle of the row: the row keeps its head, a new row takes its tail, and both reach Ana', async () => {
    const { a, b } = await pair({ [PACK]: LINKED })
    const head = `Pack [[id:${FERRY}][Book the ferry]]`
    const tail = 'and the tent'
    const made = newBlockId()
    // `splitEdit`'s edit for a caret before "and", the row's rows folded: its head as a text op, and a row after it.
    send(b, {
      ops: [
        { kind: 'text', blockId: PACK, content: head, before: LINKED, at: Date.now() },
        {
          kind: 'create',
          blockId: made,
          placementId: randomUUID(),
          parentId: TRIP,
          position: positionAfterLast(b.db, TRIP),
          content: tail,
          at: Date.now(),
          task: null,
        },
      ],
    })
    expect(under(b, TRIP)).toEqual(['Book the ferry', head, tail])
    await until('Ana’s index holds both rows', () => a.text(PACK) === head && a.text(made) === tail)
    expect(under(a, TRIP)).toEqual(['Book the ferry', head, tail])
    await documentsAgree(a, b)
  }, 60_000)

  // #2453's probe pasted into a row holding a link, as `e2e/shared-node-first-enter.spec.ts` does; a plain row took the paste already.
  for (const [what, text] of [
    ['a row holding a link', LINKED],
    ['a plain row', 'Pack the maps'],
  ] as const) {
    it(`a paste of three lines at the end of ${what}: the first goes into the row, the others make rows, and Ana gets all three`, async () => {
      const { a, b } = await pair(text === LINKED ? { [PACK]: LINKED } : {})
      const lines = [' and sun cream', 'Buy a map', 'Check the stove']
      const made = [newBlockId(), newBlockId()]
      const first = positionAfterLast(b.db, TRIP)
      // `linesEdit`'s edit: the row's text with the first line, then a row after it for each other line, marked pasted (F6).
      const create = (at: number, position: string): CreateOp => ({
        kind: 'create',
        blockId: made[at] ?? '',
        placementId: randomUUID(),
        parentId: TRIP,
        position,
        content: lines[at + 1] ?? '',
        at: Date.now(),
        task: null,
        origin: 'pasted',
      })
      send(b, {
        ops: [
          { kind: 'text', blockId: PACK, content: `${text}${lines[0] ?? ''}`, before: text, at: Date.now() },
          create(0, first),
          create(1, generateKeyBetween(first, null)),
        ],
      })
      const rows = ['Book the ferry', `${text} and sun cream`, 'Buy a map', 'Check the stove']
      expect(under(b, TRIP)).toEqual(rows)
      await until('Ana’s index holds the three lines', () => under(a, TRIP).join('\n') === rows.join('\n'))
      await documentsAgree(a, b)
    }, 60_000)
  }

  it('a Backspace at the start of a row joins it to the row above that holds a link, and Ana gets the join', async () => {
    const { a, b } = await pair({ [PACK]: LINKED })
    const joined = `${LINKED}The harbour map`
    // `mergeEdit`'s edit for "The harbour map", the first row under the row: the row above takes its text, and it goes to the Trash.
    send(b, {
      ops: [
        { kind: 'text', blockId: PACK, content: joined, before: LINKED, at: Date.now() },
        { kind: 'trash', blockId: MAPS, placementId: placeOf(b, MAPS), parentId: PACK },
      ],
    })
    expect(b.text(PACK)).toBe(joined)
    await until('Ana’s index holds the join', () => a.text(PACK) === joined && under(a, PACK).length === 0)
    await documentsAgree(a, b)
  }, 60_000)

  it('a Backspace at the start of a row that holds a link joins it to the plain row above, and Ana gets the join', async () => {
    const linkedMap = `The harbour map, see [[id:${FERRY}][Book the ferry]]`
    const { a, b } = await pair({ [MAPS]: linkedMap })
    const joined = `Pack the maps${linkedMap}`
    send(b, {
      ops: [
        { kind: 'text', blockId: PACK, content: joined, before: 'Pack the maps', at: Date.now() },
        { kind: 'trash', blockId: MAPS, placementId: placeOf(b, MAPS), parentId: PACK },
      ],
    })
    expect(b.text(PACK)).toBe(joined)
    await until('Ana’s index holds the join', () => a.text(PACK) === joined && under(a, PACK).length === 0)
    await documentsAgree(a, b)
  }, 60_000)

  it('a file’s link added to the row through the History, then undone and redone: Ana takes each', async () => {
    const { a, b } = await pair({})
    const win = await windowOf(b)
    const attached = 'Pack the maps [[file:attachments/ferry-times.pdf][ferry-times.pdf]]'
    // A file dropped on the row with no editor mounted (`useFileDrop`): the window's recorded text write, with no type.
    await win.updateBlock(PACK, attached, null)
    await until('Ana’s index holds the link', () => a.text(PACK) === attached)

    await win.undo()
    expect(b.text(PACK)).toBe('Pack the maps')
    await until('Ana’s index takes the undo', () => a.text(PACK) === 'Pack the maps')
    await win.redo()
    expect(b.text(PACK)).toBe(attached)
    await until('Ana’s index takes the redo', () => a.text(PACK) === attached)
    await documentsAgree(a, b)
    expect(win.refused).toEqual([])
  }, 60_000)

  it('a text op of an outline edit alone, as a connection sends it, rewrites the row and reaches Ana', async () => {
    const { a, b } = await pair({ [PACK]: LINKED })
    const edited = LINKED.replace('the tent', 'the stove')
    send(b, { ops: [{ kind: 'text', blockId: PACK, content: edited, before: LINKED, at: Date.now() }] })
    expect(b.text(PACK)).toBe(edited)
    await until('Ana’s index holds the edit', () => a.text(PACK) === edited)
    await documentsAgree(a, b)
  }, 60_000)

  it('a web link’s label edited and the link removed, as the window writes each with no type: Ana takes both', async () => {
    const web = 'Pack the maps, see [[https://example.org/ferry][the timetable]]'
    const { a, b } = await pair({ [PACK]: web })
    // Edit link label (`useEditLinkLabel`): the row's text with the link kept, written with no type. A web link's
    // label travels with it; a link to a node reads the node's name on each side (D3).
    const labelled = web.replace('][the timetable]]', '][the ferry times]]')
    updateBlock(b.ctx, PACK, labelled, null)
    b.indexChanged()
    expect(b.text(PACK)).toBe(labelled)
    await until('Ana’s index holds the edited label', () => a.text(PACK) === labelled)
    // Remove link (`useRemoveLink`): the label stays as words, the link goes.
    const plain = 'Pack the maps, see the ferry times'
    updateBlock(b.ctx, PACK, plain, null)
    b.indexChanged()
    expect(b.text(PACK)).toBe(plain)
    await until('Ana’s index holds the row without its link', () => a.text(PACK) === plain)
    await documentsAgree(a, b)
  }, 60_000)
})
