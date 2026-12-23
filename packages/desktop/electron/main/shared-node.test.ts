// The shared node's service (the multiplayer spike,
// docs/plans/multiplayer-spike.md step 4), on an index loaded in the test and
// a relay client standing in for the relay: a window's open gets the rows the
// document shares; an update from the relay reaches every window and, half a
// moment later, the index's row; a window's update goes to the relay and the
// other windows; a run with nothing changed writes nothing; and a row a window
// let go of is never written.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { present } from '@aleph/shared'
import { loro } from './document/loro.js'
import { getBlock } from './services/block-reads.js'
import type { Ctx } from './services/context.js'
import { SharedNode, sharedNodeSettings } from './shared-node.js'
import type { RelayClientOptions } from './shared-relay-client.js'
import { waitUntil } from '../../test-support/session-waits.js'
import { drawer } from '../../test-support/org-headings.js'
import { withIndex } from '../../test-support/with-index.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
// The ids of the rows written.
const written = vi.hoisted(() => [] as string[])
vi.mock('./services/block-edits.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./services/block-edits.js')>()
  return {
    ...real,
    updateBlock: (...args: Parameters<typeof real.updateBlock>) => {
      written.push(args[1])
      return real.updateBlock(...args)
    },
  }
})

const TRIP = 'sn000000-0000-4000-a000-000000000001'
const FERRY = 'sn000000-0000-4000-a000-000000000002'
const PACK = 'sn000000-0000-4000-a000-000000000003'
const CALL = 'sn000000-0000-4000-a000-000000000004'
const BOLD = 'sn000000-0000-4000-a000-000000000005'
const CAMPING = 'sn000000-0000-4000-a000-000000000006'
const MENTION = `[[id:${CAMPING}][Camping list]]`

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  `*** Camping list\n${drawer(CAMPING)}` +
  `*** Trip plan\n${drawer(TRIP)}` +
  `**** Book the ferry\n${drawer(FERRY)}` +
  `**** Pack ${MENTION} and maps\n${drawer(PACK)}` +
  `**** Call the harbour office\n${drawer(CALL)}` +
  `**** A *bold* plan\n${drawer(BOLD)}`

let dir = ''
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-shared-node-'))
  written.length = 0
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

/** A service on `ctx`, with a relay that records what it is sent and windows that record what they hear. */
function serviceOn(ctx: Ctx) {
  const toRelay: Uint8Array[] = []
  const heard = new Map<number, Uint8Array[]>()
  let relay: RelayClientOptions | null = null
  const service = new SharedNode({
    nodeId: TRIP,
    relayUrl: 'http://127.0.0.1:1',
    dir,
    getCtx: () => ctx,
    sendTo: (id, update) => {
      heard.set(id, [...(heard.get(id) ?? []), update])
      return true
    },
    connect: (options) => {
      relay = options
      return { send: (u) => toRelay.push(u), stop: () => {} }
    },
    writeMs: 20,
  })
  return { service, toRelay, heard, relay: () => present(relay) }
}

/** Another copy's edit of `row`, made from `base`: `insert` at `at`. */
function editFrom(base: Uint8Array, row: string, at: number, insert: string): Uint8Array {
  const other = new loro.LoroDoc()
  try {
    other.setPeerId(91n)
    other.import(base)
    const text = other.getMap('rows').get(row) as InstanceType<typeof loro.LoroText>
    text.insert(at, insert)
    text.free()
    other.commit()
    return other.export({ mode: 'update' })
  } finally {
    other.free()
  }
}

describe('the launch settings', () => {
  it('are read in the Server channel alone, and only with both', () => {
    const env = { ALEPH_SHARED_NODE: TRIP, ALEPH_RELAY_URL: 'http://127.0.0.1:9' }
    expect(sharedNodeSettings('Aleph Server', env)).toEqual({ nodeId: TRIP, relayUrl: 'http://127.0.0.1:9' })
    expect(sharedNodeSettings('Aleph Dev', env)).toBeNull()
    expect(sharedNodeSettings('Aleph', env)).toBeNull()
    expect(sharedNodeSettings('Aleph Server', { ALEPH_SHARED_NODE: TRIP })).toBeNull()
  })
})

describe('the shared node', () => {
  it('opens with the rows it shares, from the relay’s first record, and sends what it holds', async () => {
    await withIndex(SOURCE, async (ctx) => {
      const { service, toRelay, relay } = serviceOn(ctx)
      try {
        const open = present(service.open(1))
        expect(open.nodeId).toBe(TRIP)
        expect(open.rows).toEqual([FERRY, PACK, CALL].sort())
        expect(open.snapshot.byteLength).toBeGreaterThan(0)
        expect(relay().after).toBe(0)
        expect(relay().room).toMatch(new RegExp(`^${TRIP}-[0-9a-f]{16}$`))
        expect(toRelay).toHaveLength(1)
        // A second window gets the same document and starts nothing more.
        expect(present(service.open(2)).rows).toEqual(open.rows)
        expect(toRelay).toHaveLength(1)
      } finally {
        service.stop()
      }
      await Promise.resolve()
    })
  })

  it('writes the relay’s update into the index, sends it to every window, and writes nothing more when nothing changed', async () => {
    await withIndex(SOURCE, async (ctx) => {
      const { service, heard, relay, toRelay } = serviceOn(ctx)
      try {
        const open = present(service.open(1))
        service.open(2)
        const update = editFrom(open.snapshot, PACK, 0, 'Then ')
        relay().onUpdate(update)
        relay().onSeq(1)
        expect(heard.get(1)).toEqual([update])
        expect(heard.get(2)).toEqual([update])
        expect(toRelay).toHaveLength(1)
        await waitUntil(() => getBlock(ctx, PACK).content === `Then Pack ${MENTION} and maps`)
        expect(written).toEqual([PACK])
        // The same record again changes nothing, and nothing is written.
        relay().onUpdate(update)
        service.flush()
        await new Promise((resolve) => setTimeout(resolve, 60))
        expect(written).toHaveLength(1)
      } finally {
        service.stop()
      }
    })
  })

  it('sends a window’s update to the relay and the other windows, never back to its own', async () => {
    await withIndex(SOURCE, async (ctx) => {
      const { service, heard, toRelay } = serviceOn(ctx)
      try {
        const open = present(service.open(1))
        service.open(2)
        const update = editFrom(open.snapshot, FERRY, 14, ' on Friday')
        service.update(1, update)
        expect(heard.get(1)).toBeUndefined()
        expect(heard.get(2)).toEqual([update])
        expect(toRelay.at(-1)).toBe(update)
        service.flush()
        expect(getBlock(ctx, FERRY).content).toBe('Book the ferry on Friday')
      } finally {
        service.stop()
      }
    })
  })

  it('never writes a row a window let go of', async () => {
    await withIndex(SOURCE, async (ctx) => {
      const { service } = serviceOn(ctx)
      try {
        const open = present(service.open(1))
        service.release(CALL)
        service.update(1, editFrom(open.snapshot, CALL, 0, 'Then '))
        service.flush()
        expect(getBlock(ctx, CALL).content).toBe('Call the harbour office')
        expect(written).toEqual([])
      } finally {
        service.stop()
      }
    })
  })

  it('keeps the relay’s number for the next start, and opens no node the index lacks', async () => {
    await withIndex(SOURCE, async (ctx) => {
      const first = serviceOn(ctx)
      first.service.open(1)
      first.relay().onSeq(4)
      first.service.stop()
      const again = serviceOn(ctx)
      again.service.open(1)
      expect(again.relay().after).toBe(4)
      again.service.stop()
      const error = vi.spyOn(console, 'error').mockImplementation(() => {})
      const missing = new SharedNode({
        nodeId: 'sn000000-0000-4000-a000-0000000000ff',
        relayUrl: 'http://127.0.0.1:1',
        dir,
        getCtx: () => ctx,
        sendTo: () => true,
      })
      expect(missing.open(1)).toBeNull()
      missing.stop()
      error.mockRestore()
      await Promise.resolve()
    })
  })
})
