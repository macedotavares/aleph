// A row of a node someone else shared that reaches the person's Trash (backlog #2287): Bea shares her trip plan, Ana
// joins it, and Bea deletes a row that holds a row under it. The row goes to Ana's Trash too. While Ana never placed the
// node, her folder should hold none of its text, the Trash's file with the rest; once she places it, the node's trashed
// rows are written as any row is.
//
// While the node is unplaced, the entry is in her index alone: the trash file leaves it out (`keptApart`,
// `../services/theirs-trash.ts`), and the next open keeps it though no file holds it.
//
// The relay runs in this process, over a real socket. `Date` is pinned, so both files stamp alike. Every name and every
// row is invented.

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { HOME_BLOCK_ID } from '@aleph/shared'
import { leftOut } from '../org-file-state.js'
import { renderFolder } from '../org-sync/sync.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { removePlacement } from '../services/placement-edits.js'
import { restoreBlock, trashBlock } from '../services/trash.js'
import { TrashFile, unwrittenBeside, writeTrashFile } from '../workspace-trash.js'
import { EMPTY_WORKSPACE, MAPS, PACK, TRIP, TRIP_WORKSPACE, documentOf, member, removeRoots, testActor, until, type Member } from './test-support.js'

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

function start(name: 'ana' | 'bea', text: string): Member {
  const actor = name === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')
  const made = member({ actor, relay: relay.address, text, clock: () => Date.now(), roots })
  members.push(made)
  return made
}

/** Bea with her trip plan shared, and Ana joined to it by its link, in no place of her outline. */
async function pair(): Promise<{ a: Member; b: Member }> {
  const b = start('bea', TRIP_WORKSPACE)
  const a = start('ana', EMPTY_WORKSPACE)
  expect(await b.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await b.service.nodes())[0]?.opened === true)
  const invited = await b.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await a.service.join(invited.link)).toEqual({ ok: true })
  await until('Ana’s index holds the node', () => a.text(MAPS) !== undefined)
  await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))
  return { a, b }
}

const inTrash = (one: Member, block: string): boolean => one.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(block) !== undefined

/** A save of the member's index: its org files, then its trash file, as the writer brings them to the folder. */
function save(one: Member): void {
  one.saveFiles()
  expect(writeTrashFile(one.db, one.folder, renderTrash(one.db, renderFolder(one.db).written))).toBe(true)
}

/** Every file under `dir`, by its path from it. */
function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
}

/** The files under `dir` whose bytes hold one of `needles`, each with the needle found. */
function filesHolding(dir: string, needles: readonly string[]): string[] {
  const found: string[] = []
  for (const path of filesUnder(dir)) {
    const bytes = readFileSync(join(dir, path))
    for (const needle of needles) if (bytes.includes(needle)) found.push(`${path}: ${needle}`)
  }
  return found.sort()
}

const trashFile = (one: Member): string => {
  const path = join(one.folder, '.aleph', 'trash.org')
  return existsSync(path) ? readFileSync(path, 'utf8') : ''
}

const TEXTS = ['Pack the maps', 'The harbour map'] as const

describe('a trashed row of a node someone else shared', () => {
  /** Ana's index once Bea deleted "Pack the maps", with the node in no place of Ana's. */
  async function deleted(): Promise<{ a: Member; b: Member }> {
    const both = await pair()
    trashBlock(both.b.ctx, PACK)
    await until('Ana’s index holds the row in her Trash', () => inTrash(both.a, PACK))
    return both
  }

  it('reaches no file of a member who never placed the node, and the next open keeps it', async () => {
    const { a } = await deleted()
    save(a)
    expect(filesHolding(a.folder, TEXTS)).toEqual([])
    const { written } = renderFolder(a.db)
    const dropped = unwrittenBeside(a.db, leftOut(a.db, written), renderTrash(a.db, written))
    expect(dropped.filter((id) => id === PACK || id === MAPS)).toEqual([])
  }, 60_000)

  it('goes back into the node for everyone when a member who never placed it restores it', async () => {
    const { a, b } = await deleted()
    save(a)
    restoreBlock(a.ctx, PACK)
    await until('Bea’s node holds the row again', () => !inTrash(b, PACK) && b.text(MAPS) === 'The harbour map')
    expect(inTrash(a, PACK)).toBe(false)
  }, 60_000)

  it('stands under its row alone once it is restored, and is kept apart again when it is deleted again', async () => {
    const { a, b } = await deleted()
    const places = (): unknown[] => a.db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(PACK)
    restoreBlock(b.ctx, PACK)
    await until('Ana’s index holds the row live', () => !inTrash(a, PACK))
    expect(places()).toEqual([TRIP])
    trashBlock(b.ctx, PACK)
    await until('Ana’s index holds it in her Trash again', () => inTrash(a, PACK))
    restoreBlock(a.ctx, PACK)
    expect(places()).toEqual([TRIP])
    save(a)
    expect(filesHolding(a.folder, TEXTS)).toEqual([])
  }, 60_000)

  it('is written once the member places the node, and left out once they take the place away, with no write to the row', async () => {
    const { a } = await deleted()
    const file = new TrashFile(a.db, a.folder)
    const text = (): string => file.render(renderFolder(a.db).written, { blocks: [], parents: [], globals: false }).text
    expect(text()).toBe('')
    a.place(TRIP)
    for (const words of TEXTS) expect(text()).toContain(words)
    const place = a.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(TRIP, HOME_BLOCK_ID) as string
    removePlacement(a.ctx, place)
    expect(text()).toBe('')
    expect(inTrash(a, PACK)).toBe(true)
  }, 60_000)

  it.each([
    ['Bea deleted it', (_: Member, b: Member) => b],
    ['Ana deleted it', (a: Member) => a],
  ])(
    'goes with the node, and leaves Ana with nothing, when Bea stops sharing and %s',
    async (_, who) => {
      const { a, b } = await pair()
      trashBlock(who(a, b).ctx, PACK)
      await until('both hold the row in their Trash', () => inTrash(a, PACK) && inTrash(b, PACK))
      await until('Bea’s computer heard all', () => documentOf(a, TRIP) === documentOf(b, TRIP))
      expect(await b.service.network({ do: 'stop', node: TRIP })).toEqual({ ok: true, node: TRIP })
      await until('the node is gone from Ana’s index', () => a.text(TRIP) === undefined)
      const texts = a.db.prepare('SELECT content FROM blocks').pluck().all() as string[]
      expect([...TEXTS, 'Trip plan', 'Book the ferry'].filter((words) => texts.includes(words))).toEqual([])
      expect(a.db.prepare('SELECT block_id FROM trash').pluck().all()).toEqual([])
      expect(a.db.prepare('SELECT COUNT(*) FROM shared_trash_waiting').pluck().get()).toBe(0)
      save(a)
      expect(filesHolding(a.folder, [...TEXTS, 'Trip plan', 'Book the ferry'])).toEqual([])
    },
    60_000,
  )

  it('is written in full once the member places the node', async () => {
    const { a, b } = await pair()
    a.place(TRIP)
    trashBlock(b.ctx, PACK)
    await until('Ana’s index holds the row in her Trash', () => inTrash(a, PACK))
    save(a)
    const trash = trashFile(a)
    for (const words of TEXTS) expect(trash).toContain(words)
  }, 60_000)

  it('leaves the node’s document with no record of it, and its history with its text', async () => {
    const { a, b } = await pair()
    const before = a.service.peek(TRIP)?.document.point()
    if (before === undefined) throw new Error('Ana holds no document of the node')
    trashBlock(b.ctx, PACK)
    await until('Ana’s index holds the row in her Trash', () => inTrash(a, PACK))
    await until('Ana’s document holds no record of the row', () => a.service.peek(TRIP)?.document.has(PACK) === false)
    const document = a.service.peek(TRIP)?.document
    expect(document?.has(MAPS)).toBe(false)
    const past = document?.textsAt(before, () => 'a node')
    expect(past?.get(PACK)).toBe('Pack the maps')
    expect(past?.get(MAPS)).toBe('The harbour map')
  }, 60_000)
})
