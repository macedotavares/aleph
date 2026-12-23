import { PILL_CHAR } from '@aleph/shared'
import { describe, expect, it, vi } from 'vitest'
import { sharedHub } from '../../test-support/shared-copies.js'
import type { SharedBridge } from '../lib/shared-ipc.js'
import { createSharedReplica, type SharedBinder, type SharedReplica, type SharedRow } from './shared-replica.js'

const ROW = 'row-1'
const OTHER = 'row-2'
const NOTE = '33333333-3333-4333-8333-333333333333'

const rows = [
  { id: ROW, content: 'Call the harbour office' },
  { id: OTHER, content: `Pack [[id:${NOTE}][Camping list]] and maps` },
]

/** A copy that has opened, and its row `id`. */
async function opened(replica: SharedReplica, id = ROW): Promise<SharedRow> {
  if (replica.row(id) === null) await new Promise<void>((resolve) => replica.whenOpen(resolve))
  const row = replica.row(id)
  if (row === null) throw new Error(`no shared row ${id}`)
  return row
}

const quiet = (): SharedBinder => ({ flush: vi.fn(), beforeRemote: vi.fn(), afterRemote: vi.fn(), holding: () => false })

describe('the window copy of the shared node', () => {
  it('loads Loro with its WebAssembly inlined, and takes the snapshot', async () => {
    const hub = sharedHub(rows)
    const row = await opened(createSharedReplica(hub.bridge()), OTHER)
    expect(row.read()).toEqual({ text: `Pack ${PILL_CHAR} and maps`, pills: [{ at: 5, id: NOTE, label: 'Camping list' }] })
  })

  it('asks the main process once, and loads nothing where no node is shared', async () => {
    const open = vi.fn(async () => null)
    const load = vi.fn()
    const off = vi.fn()
    const bridge: SharedBridge = { open, send: vi.fn(), release: vi.fn(), onUpdate: () => off }
    const replica = createSharedReplica(bridge, load)
    const opened = vi.fn()
    replica.whenOpen(opened)
    expect(replica.row(ROW)).toBeNull()
    expect(replica.row(OTHER)).toBeNull()
    await new Promise((r) => setTimeout(r, 0))
    expect(replica.row(ROW)).toBeNull()
    expect(open).toHaveBeenCalledTimes(1)
    expect(load).not.toHaveBeenCalled()
    expect(off).toHaveBeenCalled()
    expect(opened).not.toHaveBeenCalled()
  })

  it('listens before it asks, so an update sent during the open is merged', async () => {
    const hub = sharedHub(rows)
    const writer = await opened(createSharedReplica(hub.bridge()))
    const inner = hub.bridge()
    let letOpen = (): void => undefined
    const gate = new Promise<void>((resolve) => {
      letOpen = resolve
    })
    // The snapshot is taken at once; the answer reaches the window after the write.
    const late: SharedBridge = {
      ...inner,
      open: async () => {
        const answer = await inner.open()
        await gate
        return answer
      },
    }
    const reader = createSharedReplica(late)
    reader.row(ROW)
    await new Promise((r) => setTimeout(r, 0))
    writer.write({ text: 'Call the harbour office now', pills: [] }, 27)
    await hub.settle()
    letOpen()
    const row = await opened(reader)
    expect(row.read().text).toBe('Call the harbour office now')
  })

  it('sends one update for a write, and none for a write that changes nothing', async () => {
    const hub = sharedHub(rows)
    const bridge = hub.bridge()
    const row = await opened(createSharedReplica(bridge))
    row.write({ text: 'Call the harbour office', pills: [] }, 0)
    expect(bridge.sent).toHaveLength(0)
    row.write({ text: 'Call the old harbour office', pills: [] }, 13)
    expect(bridge.sent).toHaveLength(1)
    expect(row.read().text).toBe('Call the old harbour office')
  })

  it('marks a new pill and a relabelled one', async () => {
    const hub = sharedHub(rows)
    const row = await opened(createSharedReplica(hub.bridge()), OTHER)
    row.write(
      {
        text: `Pack ${PILL_CHAR} and maps ${PILL_CHAR}`,
        pills: [
          { at: 5, id: NOTE, label: 'Camping list' },
          { at: 16, id: NOTE, label: 'Camping list' },
        ],
      },
      17,
    )
    row.write(
      {
        text: `Pack ${PILL_CHAR} and maps ${PILL_CHAR}`,
        pills: [
          { at: 5, id: NOTE, label: 'Gear' },
          { at: 16, id: NOTE, label: 'Camping list' },
        ],
      },
      null,
    )
    expect(row.read().pills).toEqual([
      { at: 5, id: NOTE, label: 'Gear' },
      { at: 16, id: NOTE, label: 'Camping list' },
    ])
  })

  it('tells a bound editor which rows a remote change touched, and nothing for its own echo', async () => {
    const hub = sharedHub(rows)
    const a = await opened(createSharedReplica(hub.bridge()))
    const replicaB = createSharedReplica(hub.bridge())
    const b = await opened(replicaB)
    const other = await opened(replicaB, OTHER)
    const binder = quiet()
    const otherBinder = quiet()
    b.bind(binder)
    other.bind(otherBinder)
    a.write({ text: 'Call the harbour office soon', pills: [] }, 28)
    await hub.settle()
    expect(binder.flush).toHaveBeenCalledTimes(1)
    expect(binder.beforeRemote).toHaveBeenCalledTimes(1)
    expect(binder.afterRemote).toHaveBeenCalledWith(true)
    expect(otherBinder.afterRemote).toHaveBeenCalledWith(false)
    // B's own write comes back from the relay: nothing changed.
    vi.mocked(binder.afterRemote).mockClear()
    b.write({ text: 'Call the harbour office very soon', pills: [] }, 28)
    await hub.settle()
    expect(binder.afterRemote).not.toHaveBeenCalledWith(true)
  })

  it('holds changes from elsewhere while held, and merges them when let go', async () => {
    const hub = sharedHub(rows)
    const a = await opened(createSharedReplica(hub.bridge()))
    const replicaB = createSharedReplica(hub.bridge())
    const b = await opened(replicaB)
    const letGo = replicaB.holdRemote()
    a.write({ text: 'Call the harbour office soon', pills: [] }, 28)
    await hub.settle()
    expect(b.read().text).toBe('Call the harbour office')
    letGo()
    letGo()
    expect(b.read().text).toBe('Call the harbour office soon')
  })

  it('holds changes while a binder holds them, looking again every 50 ms', async () => {
    const hub = sharedHub(rows)
    const a = await opened(createSharedReplica(hub.bridge()))
    const b = await opened(createSharedReplica(hub.bridge()))
    let menu = true
    b.bind({ ...quiet(), holding: () => menu })
    a.write({ text: 'Call the harbour office soon', pills: [] }, 28)
    await hub.settle()
    await new Promise((r) => setTimeout(r, 60))
    expect(b.read().text).toBe('Call the harbour office')
    menu = false
    await new Promise((r) => setTimeout(r, 60))
    expect(b.read().text).toBe('Call the harbour office soon')
  })

  it('keeps a caret and a selection by the characters beside them (D7)', async () => {
    const hub = sharedHub(rows)
    const a = await opened(createSharedReplica(hub.bridge()))
    const b = await opened(createSharedReplica(hub.bridge()))
    const at = (text: string, caret: number) => {
      a.write({ text, pills: [] }, caret)
    }
    // "Call the harbour office": a caret at 5, before "the".
    const zero = b.anchor(0, 0)
    const caret = b.anchor(5, 5)
    const word = b.anchor(9, 16)
    at('Xx Call the harbour office', 3)
    await hub.settle()
    expect(b.resolve(caret)).toEqual([8, 8])
    expect(b.resolve(zero)).toEqual([0, 0])
    expect(b.resolve(word)).toEqual([12, 19])
    const atCaret = b.anchor(8, 8)
    const selection = b.anchor(12, 19)
    // Typed exactly at the caret, then at each end of the selection: the caret stays, the selection keeps its word.
    at('Xx Call yy the harbour office', 11)
    at('Xx Call yy the zzharbour office', 17)
    at('Xx Call yy the zzharbourww office', 26)
    await hub.settle()
    expect(b.read().text).toBe('Xx Call yy the zzharbourww office')
    expect(b.resolve(atCaret)).toEqual([8, 8])
    const [s, e] = b.resolve(selection)
    expect(b.read().text.slice(s, e)).toBe('harbour')
  })

  it('stops sharing a released row, and tells the main process', async () => {
    const hub = sharedHub(rows)
    const bridge = hub.bridge()
    const replica = createSharedReplica(bridge)
    const row = await opened(replica)
    const binder = quiet()
    row.bind(binder)
    replica.release(ROW)
    expect(bridge.releasedIds).toEqual([ROW])
    expect(replica.isShared(ROW)).toBe(false)
    expect(replica.row(ROW)).toBeNull()
    row.write({ text: 'gone', pills: [] }, 4)
    expect(bridge.sent).toHaveLength(0)
  })
})
