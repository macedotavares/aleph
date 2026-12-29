// A shared node's versions, end to end between two members over a real relay
// (docs/plans/shared-node.md, SN5): who made each, the page as it was, and
// Restore, its undo and its redo for everyone in the node, with what the
// other person typed since left alone. Every person is invented.

import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { present, SHARED_VIEW_ONLY, type NodeVersion } from '@aleph/shared'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { GIT } from '../../../test-support/session-waits.js'
import {
  EMPTY_WORKSPACE,
  FERRY,
  MAPS,
  PACK,
  TRIP,
  TRIP_WORKSPACE,
  member,
  removeRoots,
  testActor,
  testInstance,
  until,
  type Member,
} from '../sharing/test-support.js'
import { nodeVersions } from './restore.js'
import { applySharedReceipt, restoreSharedVersion, sharedVersionIn } from './shared-history.js'
import { VersionIndexes } from './version-indexes.js'
import { WorkspaceHistory } from './workspace-history.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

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

const minute = (at: number) => vi.setSystemTime(AT + at * 60_000)

/** Ana's and Bea's computers, the trip plan shared between them. */
async function pair(): Promise<[a: Member, b: Member]> {
  const instance = testInstance([
    { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
    { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Sousa' },
  ])
  const common = { relay: relay.address, clock: () => Date.now(), roots, instance }
  const a = member({ ...common, actor: testActor(ana, anaDesktop, 'Ana Lima'), text: TRIP_WORKSPACE })
  const b = member({ ...common, actor: testActor(bea, beaLaptop, 'Bea Sousa'), text: EMPTY_WORKSPACE })
  members = [a, b]
  await b.service.settle()
  await a.service.network({ do: 'find', typed: '@bea' })
  expect(await a.service.network({ do: 'share', node: TRIP, person: bea.key, role: 'edit' })).toEqual({ ok: true, node: TRIP })
  await until('Bea has the request', async () => (await b.service.state()).requests.length === 1)
  await b.service.network({ do: 'accept', room: present((await b.service.state()).requests[0]).room })
  await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
  return [a, b]
}

/** Each version as the bar has it, newest first: who, whether the page itself changed, and how many rows under it. */
const listed = async (one: Member, id: string) => (await nodeVersions(one.ctx, id)).map((v: NodeVersion) => (v.first ? 'first' : [v.by, v.self, v.changed]))

it('lists who changed what, opens the page as it was, and restores it for everyone, whose own later words an undo keeps', async () => {
  const [a, b] = await pair()
  const [wa, wb] = [a.window(TRIP), b.window(TRIP)]
  const both = (id: string, text: string) => until(`both read “${text}”`, () => a.text(id) === text && b.text(id) === text)
  minute(10)
  wa.type(FERRY, 0, 'Today: ')
  await both(FERRY, 'Today: Book the ferry')
  minute(20)
  wb.type(PACK, 13, ' and the tent')
  wb.type(MAPS, 0, 'Fold ')
  await both(MAPS, 'Fold The harbour map')
  await both(PACK, 'Pack the maps and the tent')

  // Each reads the other by name, and their own as theirs.
  expect(await listed(a, TRIP)).toEqual([[['Bea Sousa'], false, 2], [[null], false, 1], 'first'])
  expect(await listed(b, TRIP)).toEqual([[[null], false, 2], [['Ana Lima'], false, 1], 'first'])
  // A row's own history leaves out what changed elsewhere in the node.
  expect(await listed(a, FERRY)).toEqual([[[null], true, 0], 'first'])
  expect(a.service.peek(TRIP)?.state.persons).toEqual({ [anaDesktop.key]: ana.key, [beaLaptop.key]: bea.key })

  // The page as it was after Ana's words and before Bea's, the rest of her workspace as it is.
  const [, anas, shared] = await nodeVersions(a.ctx, TRIP)
  const dir = mkdtempSync(join(tmpdir(), 'aleph-shared-history-'))
  roots.push(dir)
  const versions = new VersionIndexes(present(WorkspaceHistory.open({ gitPath: GIT, dir, build: 'b' })), () => undefined, 'test')
  const opened = versions.openShared(a.ctx, present(anas).commit, TRIP)
  expect(opened).toMatchObject({ exists: true, marks: { added: [], changed: [FERRY], removed: [] } })
  expect(sharedVersionIn(opened.scope)).toBe(present(anas).commit)
  const past = versions.ctx(opened.scope).db
  const reads = (id: string) => past.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id)
  expect([FERRY, PACK, MAPS].map(reads)).toEqual(['Today: Book the ferry', 'Pack the maps', 'The harbour map'])
  // A view on the page asks through the index's own functions.
  expect(past.prepare("SELECT aleph_fold('ÉVORA')").pluck().get()).toBe('évora')
  expect(() => versions.cleanDb(opened.scope)).toThrow('no longer open')
  versions.closeAll()
  expect(a.text(PACK)).toBe('Pack the maps and the tent')

  // Bea puts the node back as it was shared; Ana reads it so too, and it is a version of Bea's.
  minute(30)
  const receipt = await restoreSharedVersion(b.ctx, present(shared).commit, TRIP)
  expect(b.text(FERRY)).toBe('Book the ferry')
  expect(receipt.blocks.sort()).toEqual([FERRY, PACK, MAPS])
  await both(FERRY, 'Book the ferry')
  await both(PACK, 'Pack the maps')
  await both(MAPS, 'The harbour map')
  expect((await listed(a, TRIP))[0]).toEqual([['Bea Sousa'], false, 3])

  // Ana goes on typing, and Bea undoes her Restore: the texts come back, Ana's words with them.
  minute(40)
  wa.type(FERRY, 14, ', please')
  await both(FERRY, 'Book the ferry, please')
  await applySharedReceipt(b.ctx, present(receipt.shared), 'before')
  await both(FERRY, 'Today: Book the ferry, please')
  await both(PACK, 'Pack the maps and the tent')
  await applySharedReceipt(b.ctx, present(receipt.shared), 'after')
  await both(FERRY, 'Book the ferry, please')
  await both(PACK, 'Pack the maps')
}, 60_000)

it('shows its versions to someone who can only view, and takes no Restore or undo of theirs', async () => {
  const [a, b] = await pair()
  minute(10)
  b.window(TRIP).type(FERRY, 0, 'Today: ')
  await until('Ana reads Bea’s words', () => a.text(FERRY) === 'Today: Book the ferry')
  const [, shared] = await nodeVersions(b.ctx, TRIP)
  const receipt = await restoreSharedVersion(b.ctx, present(shared).commit, TRIP)
  await a.service.network({ do: 'role', node: TRIP, person: bea.key, role: 'view' })
  await until('Bea hears she can only view', async () => (await b.service.nodes())[0]?.role === 'view')
  expect((await listed(b, TRIP)).at(-1)).toBe('first')
  await expect(restoreSharedVersion(b.ctx, present(shared).commit, TRIP)).rejects.toThrow(SHARED_VIEW_ONLY)
  await expect(applySharedReceipt(b.ctx, present(receipt.shared), 'before')).rejects.toThrow(SHARED_VIEW_ONLY)
  expect(b.text(FERRY)).toBe('Book the ferry')
  await expect(restoreSharedVersion(a.ctx, 'shared-3@77', TRIP)).rejects.toThrow('not in this node’s history')
}, 60_000)
