// A row of a node someone else shared that reaches the person's Trash (backlog #2287): Bea shares her trip plan, Ana
// joins it, and Bea deletes a row that holds a row under it. The row goes to Ana's Trash too. While Ana never placed the
// node, her folder should hold none of its text, the Trash's file with the rest; once she places it, the node's trashed
// rows are written as any row is.
//
// The first rule doesn't hold yet: `.aleph/trash.org` writes the row and the row under it in full, and the next open
// drops every trash row the file leaves out (`unwrittenBeside`, `../workspace-trash.ts`), so leaving them out alone
// would lose the entry from Ana's Trash. The node's document keeps no record of a row that left it, only its history
// does, so a rebuild has nowhere to bring the entry back from. Its test is marked as failing until #2287 settles where
// the entry lives.
//
// The relay runs in this process, over a real socket. `Date` is pinned, so both files stamp alike. Every name and every
// row is invented.

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { renderFolder } from '../org-sync/sync.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { trashBlock } from '../services/trash.js'
import { writeTrashFile } from '../workspace-trash.js'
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
  it.fails(
    'reaches no file of a member who never placed the node',
    async () => {
      const { a, b } = await pair()
      trashBlock(b.ctx, PACK)
      await until('Ana’s index holds the row in her Trash', () => inTrash(a, PACK))
      save(a)
      expect(filesHolding(a.folder, TEXTS)).toEqual([])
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
