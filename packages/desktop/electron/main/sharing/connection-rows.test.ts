// Rows made, moved and deleted in a shared node by a connection Bea turned on (docs/plans/shared-node.md, SN2
// step 5; docs/plans/mcp-and-api.md): the MCP, through its socket, and the local API, over HTTP, each add a row to the
// node, move one and delete one in Bea's Aleph. Each change reaches Ana through the node's translator, and both
// documents, both indexes and both files agree after.
//
// The relay runs in this process, over a real socket. `Date` is pinned, so both files stamp alike.

import { createConnection, createServer } from 'node:net'
import { join as joinPath } from 'node:path'
import { SHARED_NOT_YET } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { Connections } from '../connections.js'
import { fillSharedBlocks } from '../org-sync/shared-blocks.js'
import type { PreferenceStore } from '../preferences.js'
import { EMPTY_WORKSPACE, FERRY, MAPS, PACK, TRIP, TRIP_WORKSPACE, documentOf, member, removeRoots, testActor, until, type Member } from './test-support.js'

const roots: string[] = []
let relay: TestRelay
let members: Member[] = []
let connections: Connections | null = null

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  relay = await startTestRelay()
})

afterEach(async () => {
  connections?.stop()
  connections = null
  for (const one of members) await one.close()
  members = []
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
  delete process.env['ALEPH_API_PORT']
})

function join(name: 'ana' | 'bea', text: string): Member {
  const actor = name === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')
  const made = member({ actor, relay: relay.address, text, clock: () => Date.now(), roots })
  members.push(made)
  return made
}

/** Ana with the trip plan shared, and Bea joined to it by a link, both holding the same document. */
async function pair(): Promise<{ a: Member; b: Member }> {
  const a = join('ana', TRIP_WORKSPACE)
  const b = join('bea', EMPTY_WORKSPACE)
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  const invited = await a.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  expect(await b.service.join(invited.link)).toEqual({ ok: true })
  await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
  await until('both see two members', async () => (await a.service.nodes())[0]?.members.length === 2 && (await b.service.nodes())[0]?.members.length === 2)
  await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP))
  return { a, b }
}

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createServer()
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => {
        resolve(port)
      })
    })
  })
}

function preferences(): PreferenceStore {
  let prefs = { connections: { mcp: false, api: false, token: null as string | null, claudeDesktopEntry: null as string | null } }
  return {
    get: () => prefs,
    set: (patch: Partial<typeof prefs>) => {
      prefs = { ...prefs, ...patch }
    },
  } as unknown as PreferenceStore
}

/** A tool's call by one of the two connections, answering the tool's text or the refusal's words. */
type Call = (tool: string, args: Record<string, unknown>) => Promise<{ result?: string; error?: string }>

/** Bea's connections, both turned on: the MCP's socket and the local API, each as an app calls it. */
async function connect(b: Member): Promise<{ mcp: Call; api: Call }> {
  process.env['ALEPH_API_PORT'] = String(await freePort())
  const socket = joinPath(b.root, 'mcp.sock')
  connections = new Connections({
    appDataDir: b.root,
    socketPath: socket,
    preferences: preferences(),
    getCtx: () => b.ctx,
    windows: () => [],
    exePath: '/aleph',
    scriptPath: '/aleph-mcp.cjs',
    claudeDesktopFolder: null,
    appName: 'Aleph',
  })
  const state = await connections.set({ mcp: true, api: true })
  const { token, apiUrl } = state
  const mcp: Call = (tool, args) =>
    new Promise((resolve, reject) => {
      const conn = createConnection(socket)
      let buffer = ''
      conn.setEncoding('utf8')
      conn.on('connect', () => conn.write(`${JSON.stringify({ id: 1, token, app: 'Claude', tool, args })}\n`))
      conn.on('data', (chunk: string) => {
        buffer += chunk
        const at = buffer.indexOf('\n')
        if (at < 0) return
        conn.end()
        const { result, error } = JSON.parse(buffer.slice(0, at)) as { result?: string; error?: string }
        resolve(error === undefined ? { result: result ?? '' } : { error })
      })
      conn.on('error', reject)
    })
  const api: Call = async (tool, args) => {
    const res = await fetch(`${apiUrl}/tools/${tool}`, {
      method: 'POST',
      body: JSON.stringify(args),
      headers: { authorization: `Bearer ${token}`, 'x-aleph-app': 'Note Helper' },
    })
    const body = (await res.json()) as { text?: string; error?: string }
    return res.ok ? { result: body.text ?? '' } : { error: body.error ?? String(res.status) }
  }
  return { mcp, api }
}

/** The rows under `parent` in a member's index, out of the Trash, in order, by their text. */
const under = (one: Member, parent: string): string[] =>
  one.db
    .prepare(
      `SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id
       WHERE p.parent_id = ? AND p.block_id NOT IN (SELECT block_id FROM trash) ORDER BY p.position, p.rowid`,
    )
    .pluck()
    .all(parent) as string[]

const inTrash = (one: Member, block: string): boolean => one.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(block) !== undefined
const sharedRows = (one: Member): string[] => one.db.prepare('SELECT block_id FROM shared_blocks ORDER BY block_id').pluck().all() as string[]

/**
 * The node's file as a member's index writes it, without the lines that say where a row came from and who changed it
 * (`:ORIGIN:`, `:CHANGED_BY:`): the shared document carries neither yet, so only the member whose connection wrote the
 * row writes them.
 */
const fileOf = (one: Member): string =>
  one
    .sharedFile(TRIP)
    .split('\n')
    .filter((line) => !line.startsWith(':ORIGIN: ') && !line.startsWith(':CHANGED_BY: '))
    .join('\n')

/** Everything that holds the node agrees, once quiet: the documents, the lists, the files, and `shared_blocks` as the whole fill names it. */
async function agree(a: Member, b: Member): Promise<void> {
  await a.service.idle()
  await b.service.idle()
  await until('both documents agree', () => documentOf(a, TRIP) === documentOf(b, TRIP)).catch(() => undefined)
  expect(documentOf(a, TRIP)).toBe(documentOf(b, TRIP))
  await until('both files agree', () => fileOf(a) === fileOf(b)).catch(() => undefined)
  expect(fileOf(b)).toBe(fileOf(a))
  expect(sharedRows(b)).toEqual(sharedRows(a))
  for (const one of [a, b]) expect(fillSharedBlocks(one.db)).toEqual({ joined: [], left: [] })
  expect(a.notes).toEqual([])
  expect(b.notes).toEqual([])
}

describe.each([['the MCP' as const], ['the local API' as const]])('rows a member changes in a shared node through %s', (path) => {
  const via = (calls: { mcp: Call; api: Call }): Call => (path === 'the MCP' ? calls.mcp : calls.api)

  it('a row it adds reaches the owner, and its text stays the node’s', async () => {
    const { a, b } = await pair()
    const call = via(await connect(b))
    const added = await call('add_nodes', { parent: TRIP, nodes: [{ text: 'Check the tide' }] })
    expect(added.error).toBeUndefined()
    await until('Ana’s index holds Bea’s row', () => under(a, TRIP).includes('Check the tide'))
    expect(under(a, TRIP)).toEqual(['Book the ferry', 'Pack the maps', 'Check the tide'])
    await agree(a, b)
    // A row under the new row, and an edit of its text, travel too.
    const made = (JSON.parse(added.result ?? '{}') as { made: Array<{ id: string }> }).made[0]?.id ?? ''
    expect((await call('edit_node', { id: made, text: 'Check the tide at six' })).error).toBeUndefined()
    expect((await call('add_nodes', { parent: made, nodes: [{ text: 'Ask the harbour' }] })).error).toBeUndefined()
    await until('Ana’s index holds the edit and the row under it', () => under(a, made).includes('Ask the harbour') && a.text(made) === 'Check the tide at six')
    await agree(a, b)
  }, 60_000)

  it('a row it moves stands in the same place for the owner', async () => {
    const { a, b } = await pair()
    const call = via(await connect(b))
    expect((await call('move_node', { id: MAPS, to: TRIP, at: 'first' })).error).toBeUndefined()
    await until('Ana’s index holds the map at the top', () => under(a, TRIP)[0] === 'The harbour map')
    expect(under(a, TRIP)).toEqual(['The harbour map', 'Book the ferry', 'Pack the maps'])
    expect(under(a, PACK)).toEqual([])
    await agree(a, b)
  }, 60_000)

  it('a row it deletes leaves the node for the owner, into the Trash', async () => {
    const { a, b } = await pair()
    const call = via(await connect(b))
    expect((await call('delete_node', { id: FERRY })).error).toBeUndefined()
    await until('Ana’s index holds the ferry in her Trash', () => inTrash(a, FERRY))
    expect(under(a, TRIP)).toEqual(['Pack the maps'])
    await agree(a, b)
  }, 60_000)

  // What doesn't travel yet (SN3) is refused in words, and nothing of it is written on either side.
  it('a tag, a property, a checkbox or a note it gives a row of the node is refused in words, and nothing changes for either member', async () => {
    const { a, b } = await pair()
    const call = via(await connect(b))
    const before = documentOf(a, TRIP)
    const file = fileOf(b)
    for (const [tool, args] of [
      ['tag', { id: FERRY, tag: 'urgent' }],
      ['set_property', { id: FERRY, property: 'status', value: 'Done' }],
      ['tick', { id: FERRY }],
      ['edit_node', { id: FERRY, note: 'Ask for a cabin' }],
      ['add_nodes', { parent: TRIP, nodes: [{ text: 'Check the tide', tags: ['urgent'] }] }],
    ] as const)
      expect(await call(tool, args)).toEqual({ error: SHARED_NOT_YET })
    await agree(a, b)
    expect(documentOf(b, TRIP)).toBe(before)
    expect(fileOf(b)).toBe(file)
    expect(under(b, TRIP)).toEqual(['Book the ferry', 'Pack the maps'])
  }, 60_000)
})
