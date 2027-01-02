import { ATOM_CHAR, type SharedRowText } from '@aleph/shared'
import { describe, expect, it, vi } from 'vitest'
import { sharedHub, type HubWindow } from '../../test-support/shared-copies.js'
import type { SharedBinder, SharedRow } from './shared-row.js'

// The window's copies of a shared node (docs/plans/shared-node.md, D13 to
// D18), two windows on one node through a stand-in for the main process.
// Examples are invented: Ana's trip plan, shared with Bea.

const CALL = 'row-call'
const PACK = 'row-pack'
const LIST = '33333333-3333-4333-8333-333333333333'
const ROWS = [
  { id: CALL, content: 'Call the harbour office' },
  { id: PACK, content: `Pack [[id:${LIST}][Camping list]] and maps` },
]

/** The row `id` of a window's copy, once it opened. */
async function opened(w: HubWindow, id = CALL): Promise<SharedRow> {
  for (let i = 0; i < 300; i++) {
    const row = w.replica.row(id)
    if (row !== null) return row
    await new Promise((r) => setTimeout(r, 5))
  }
  throw new Error(`no shared row ${id}`)
}

const plain = (text: string): SharedRowText => ({ text, spans: [] })
const quiet = (): SharedBinder => ({
  flush: vi.fn(),
  beforeRemote: vi.fn(),
  afterRemote: vi.fn(),
  released: vi.fn(),
  selection: () => null,
  beside: () => false,
  takeCaret: vi.fn(),
})

describe('the window copy of a shared node', () => {
  it('loads Loro where a shown row is shared, and reads its text with its marks', async () => {
    const hub = sharedHub(ROWS)
    const row = await opened(hub.window(), PACK)
    expect(row.read()).toEqual({ text: `Pack ${ATOM_CHAR} and maps`, spans: [{ kind: 'pill', at: 5, id: LIST }] })
    expect(row.node).toBe('node-trip')
  })

  it('asks once which nodes are shared, and loads no Loro and opens nothing where none is', async () => {
    const hub = sharedHub(ROWS)
    const w = hub.nothingShared()
    expect(w.replica.row(CALL)).toBeNull()
    expect(w.replica.row(PACK)).toBeNull()
    await new Promise((r) => setTimeout(r, 20))
    expect(w.replica.row(CALL)).toBeNull()
    expect(w.asked).toEqual({ nodes: 1, open: 0, load: 0, ancestors: 0 })
  })

  it('asks the index once where a row stands, and opens no copy for a row outside every shared node', async () => {
    const hub = sharedHub(ROWS)
    const w = hub.window()
    for (let i = 0; i < 5; i++) {
      expect(w.replica.row('row-private')).toBeNull()
      await new Promise((r) => setTimeout(r, 5))
    }
    expect(w.asked).toEqual({ nodes: 1, open: 0, load: 0, ancestors: 1 })
  })

  it('sends one update for a write, and none for a write that changes nothing', async () => {
    const hub = sharedHub(ROWS)
    const w = hub.window()
    const row = await opened(w)
    row.write(plain('Call the harbour office'), 0)
    expect(w.sent).toHaveLength(0)
    row.write(plain('Call the old harbour office'), 13)
    expect(w.sent).toHaveLength(1)
    expect(hub.mainText(CALL)).toBe('Call the old harbour office')
  })

  it('dates what is typed every ten seconds, so History can tell when (SN5)', async () => {
    const hub = sharedHub(ROWS)
    const w = hub.window()
    const row = await opened(w)
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-23T10:15:00Z') })
    try {
      for (let word = 1; word <= 20; word++) {
        vi.setSystemTime(Date.parse('2026-12-23T10:15:00Z') + word * 6000)
        row.write(plain(`Call the harbour office${' now'.repeat(word)}`), null)
      }
    } finally {
      vi.useRealTimers()
    }
    // A word every six seconds for two minutes: two words to a change, and one change by Loro's own rule.
    expect(hub.mainChangeTimes()).toHaveLength(10)
  })

  it('opens anew for someone who can only view it from now on, without what was refused as the word came', async () => {
    const hub = sharedHub(ROWS)
    const w = hub.window()
    const row = await opened(w)
    const binder = quiet()
    row.bind(binder)
    w.become('view')
    // Typed before the window heard: the main process takes none of it.
    row.write(plain('Call the harbour office now'), null)
    await hub.settle()
    expect(binder.released).toHaveBeenCalled()
    expect(hub.mainText(CALL)).toBe('Call the harbour office')
    const viewed = await opened(w)
    expect(viewed.read().text).toBe('Call the harbour office')
    expect(viewed.node).toBe('node-trip')
  })

  it('takes writes again, with no copy opened again, once they may edit', async () => {
    const hub = sharedHub(ROWS)
    const w = hub.window()
    w.become('view')
    await opened(w)
    await hub.settle()
    const opens = w.asked.open
    w.become('edit')
    await hub.settle()
    const row = await opened(w)
    row.write(plain('Call the old harbour office'), 13)
    expect(hub.mainText(CALL)).toBe('Call the old harbour office')
    expect(w.asked.open).toBe(opens)
  })

  it('writes marks with the text, and the other window reads them', async () => {
    const hub = sharedHub(ROWS)
    const a = await opened(hub.window())
    const b = await opened(hub.window())
    a.write({ text: 'Call the harbour office', spans: [{ kind: 'bold', start: 9, end: 16 }] }, null)
    await hub.settle()
    expect(b.read().spans).toEqual([{ kind: 'bold', start: 9, end: 16 }])
  })

  it('keeps bold over the words when the other window types inside them meanwhile', async () => {
    const hub = sharedHub(ROWS)
    const a = await opened(hub.window())
    const b = await opened(hub.window())
    // Ana makes "harbour" bold while Bea, not yet hearing it, types inside the word.
    a.write({ text: 'Call the harbour office', spans: [{ kind: 'bold', start: 9, end: 16 }] }, null)
    b.write(plain('Call the harxbour office'), 13)
    await hub.settle()
    const bold = [{ kind: 'bold', start: 9, end: 17 }]
    expect(a.read()).toEqual({ text: 'Call the harxbour office', spans: bold })
    expect(b.read()).toEqual({ text: 'Call the harxbour office', spans: bold })
  })

  it('tells a bound editor which rows a change from elsewhere touched', async () => {
    const hub = sharedHub(ROWS)
    const a = await opened(hub.window())
    const wb = hub.window()
    const b = await opened(wb)
    const other = await opened(wb, PACK)
    const binder = quiet()
    const otherBinder = quiet()
    b.bind(binder)
    other.bind(otherBinder)
    a.write(plain('Call the harbour office soon'), 28)
    await hub.settle()
    expect(binder.flush).toHaveBeenCalledTimes(1)
    expect(binder.beforeRemote).toHaveBeenCalledTimes(1)
    expect(binder.afterRemote).toHaveBeenCalledWith(true)
    expect(otherBinder.afterRemote).toHaveBeenCalledWith(false)
  })

  it('keeps a caret and a selection by the characters beside them (D15)', async () => {
    const hub = sharedHub(ROWS)
    const a = await opened(hub.window())
    const b = await opened(hub.window())
    const at = (text: string, caret: number) => {
      a.write(plain(text), caret)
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

  it('lands what a hold kept back beside the letters it was typed beside, after text from elsewhere (D16)', async () => {
    const hub = sharedHub(ROWS)
    const a = await opened(hub.window())
    const b = await opened(hub.window())
    // Bea composes an accent at the end of the row while Ana types at its start.
    const hold = b.hold(23, 23)
    a.write(plain('Now Call the harbour office'), 4)
    await hub.settle()
    expect(b.read().text).toBe('Now Call the harbour office')
    const caret = hold.land(plain('Call the harbour officeé'), 24)
    expect(caret).toBe(28)
    await hub.settle()
    expect(b.read().text).toBe('Now Call the harbour officeé')
    expect(a.read().text).toBe('Now Call the harbour officeé')
  })

  it('lands a mention picked in a held row as one piece, with its mark', async () => {
    const hub = sharedHub(ROWS)
    const a = await opened(hub.window())
    const b = await opened(hub.window())
    const hold = b.hold(23, 23)
    a.write(plain('Do: Call the harbour office'), 4)
    await hub.settle()
    hold.land({ text: `Call the harbour office ${ATOM_CHAR}`, spans: [{ kind: 'pill', at: 24, id: LIST }] }, 25)
    await hub.settle()
    const both = { text: `Do: Call the harbour office ${ATOM_CHAR}`, spans: [{ kind: 'pill', at: 28, id: LIST }] }
    expect(b.read()).toEqual(both)
    expect(a.read()).toEqual(both)
  })

  it('undoes this window’s own words after both typed, and keeps the other’s (D17)', async () => {
    const hub = sharedHub(ROWS)
    const wa = hub.window()
    const a = await opened(wa)
    const b = await opened(hub.window())
    a.write(plain('Call the harbour office on Friday'), 33)
    await hub.settle()
    b.write(plain('Call the harbour office on Friday soon'), 38)
    await hub.settle()
    expect(wa.replica.undo('node-trip')).toBe(true)
    await hub.settle()
    expect(a.read().text).toBe('Call the harbour office soon')
    expect(b.read().text).toBe('Call the harbour office soon')
    expect(wa.replica.redo('node-trip')).toBe(true)
    await hub.settle()
    expect(b.read().text).toBe('Call the harbour office on Friday soon')
  })

  it('resolves the other window’s caret to its offset, and keeps it by its character (D18)', async () => {
    const hub = sharedHub(ROWS)
    const a = await opened(hub.window({ person: 'ana', device: 'ana-mac' }))
    const b = await opened(hub.window({ person: 'bea', device: 'bea-mac' }))
    b.setCaret(9, 9)
    await hub.settle()
    expect(a.carets()).toEqual([{ person: 'bea', device: 'bea-mac', start: 9, end: 9 }])
    expect(b.carets()).toEqual([])
    // Ana types before Bea's caret: it moves with its letter.
    a.write(plain('So Call the harbour office'), 3)
    expect(a.carets()).toEqual([{ person: 'bea', device: 'bea-mac', start: 12, end: 12 }])
    b.setCaret(12, 19)
    await new Promise((r) => setTimeout(r, 60))
    await hub.settle()
    expect(a.carets()).toEqual([{ person: 'bea', device: 'bea-mac', start: 12, end: 19 }])
    b.clearCaret()
    await hub.settle()
    expect(a.carets()).toEqual([])
  })

  // #2342: a caret at a row's start was sent as held by the first letter, and drawn after it in the other window.
  it('reads the other window’s caret at the very offset it was sent from, the row’s start and end included (D18)', async () => {
    const hub = sharedHub(ROWS)
    const a = await opened(hub.window({ person: 'ana', device: 'ana-mac' }))
    const b = await opened(hub.window({ person: 'bea', device: 'bea-mac' }))
    const text = 'Call the harbour office'
    for (let at = 0; at <= text.length; at++) {
      b.setCaret(at, at)
      await new Promise((r) => setTimeout(r, 60))
      await hub.settle()
      expect(a.carets(), `a caret sent at ${String(at)}`).toEqual([{ person: 'bea', device: 'bea-mac', start: at, end: at }])
    }
    // A selection from the row's start keeps both ends.
    b.setCaret(0, 4)
    await new Promise((r) => setTimeout(r, 60))
    await hub.settle()
    expect(a.carets()).toEqual([{ person: 'bea', device: 'bea-mac', start: 0, end: 4 }])
  })

  it('keeps the other window’s caret where that window keeps its own, through text typed at it, before it and over it (D15, D18)', async () => {
    const hub = sharedHub(ROWS)
    const a = await opened(hub.window({ person: 'ana', device: 'ana-mac' }))
    const b = await opened(hub.window({ person: 'bea', device: 'bea-mac' }))
    const both = async (at: number, written: string, caret: number, expected: number) => {
      b.setCaret(at, at)
      await new Promise((r) => setTimeout(r, 60))
      await hub.settle()
      const own = b.anchor(at, at)
      a.write(plain(written), caret)
      await hub.settle()
      expect(b.resolve(own), 'Bea’s own caret').toEqual([expected, expected])
      expect(a.carets(), 'Bea’s caret in Ana’s window').toEqual([{ person: 'bea', device: 'bea-mac', start: expected, end: expected }])
    }
    // At the row's start, Ana types at it: both windows keep it at the start.
    await both(0, 'Now Call the harbour office', 4, 0)
    // Before it: it moves with its letter.
    await both(4, 'So Now Call the harbour office', 3, 7)
    // Its letter taken away, as a split takes the words after it: it stands where the letter was.
    await both(20, 'So Now Call the', 15, 15)
  })

  it('names the history the rows bound editors show, and ends a step only where it changed something', async () => {
    const hub = sharedHub(ROWS)
    const w = hub.window()
    const row = await opened(w)
    const { sharedTextNode, endSharedTextStep } = await import('./history/shared-text-step.js')
    // Not bound yet, the row's editor saves as a private row's does.
    expect(sharedTextNode(CALL)).toBeNull()
    const unbind = row.bind(quiet())
    expect(sharedTextNode(CALL)).toBe('node-trip')
    expect(sharedTextNode('row-private')).toBeNull()
    expect(endSharedTextStep(CALL, 'node-trip')).toBeNull()
    row.write(plain('Call the harbour office now'), 27)
    expect(endSharedTextStep(CALL, 'node-trip')).toEqual({ kind: 'sharedText', blockId: CALL, node: 'node-trip' })
    expect(endSharedTextStep(CALL, 'node-trip')).toBeNull()
    unbind()
    expect(sharedTextNode(CALL)).toBeNull()
  })

  it('ends a step with what the row’s editor holds and the copy doesn’t have yet (#2111)', async () => {
    const hub = sharedHub(ROWS)
    const w = hub.window()
    const row = await opened(w)
    const { endSharedTextStep } = await import('./history/shared-text-step.js')
    const bold: SharedRowText = { text: 'Call the harbour office', spans: [{ kind: 'bold', start: 9, end: 16 }] }
    const unbind = row.bind({
      ...quiet(),
      flush: () => {
        row.write(bold, null)
      },
    })
    expect(endSharedTextStep(CALL, 'node-trip')).toEqual({ kind: 'sharedText', blockId: CALL, node: 'node-trip' })
    expect(row.read()).toEqual(bold)
    expect(endSharedTextStep(CALL, 'node-trip')).toBeNull()
    unbind()
  })

  // SN2 step 4: Enter in a bound row makes a row whose editor binds as it mounts.
  describe('an edit at the key', () => {
    const NEW = '019b5a10-0000-7000-8000-00000000b001'
    const AT = Date.parse('2026-12-30T10:15:42Z')

    it('puts the row it makes in the copy at once, its record sent before the call returns, as the main process writes one', async () => {
      const hub = sharedHub(ROWS)
      const w = hub.window()
      await opened(w)
      const sent = w.sent.length
      expect(w.replica.atKey({ made: [{ id: NEW, parent: CALL, content: 'Bring the tickets', at: AT }], texts: [] })).toEqual([NEW])
      expect(w.replica.row(NEW)?.read()).toEqual(plain('Bring the tickets'))
      expect(w.sent.length).toBe(sent + 1)
      expect(hub.mainText(NEW)).toBe('Bring the tickets')
      expect(hub.mainRecord(NEW)).toMatchObject({ created: Date.parse('2026-12-30T10:15:00Z'), updated: Date.parse('2026-12-30T10:15:00Z') })
      // The main process writing the same row first would write the same record: Loro names it by the row's id.
      expect(hub.mainRecordId(NEW)).toBe(hub.mergeableId(NEW))
    })

    it('tells an editor that asked before the record was written, so it binds', async () => {
      const hub = sharedHub(ROWS)
      const w = hub.window()
      await opened(w)
      const heard = vi.fn()
      w.replica.watch(heard)
      expect(w.replica.row(NEW)).toBeNull()
      w.replica.atKey({ made: [{ id: NEW, parent: CALL, content: '', at: AT }], texts: [] })
      expect(heard).toHaveBeenCalled()
      expect(w.replica.row(NEW)?.read()).toEqual(plain(''))
    })

    it('leaves to the main process a row holding a mention, one under a row of no shared node, and every row for someone who can only view', async () => {
      const hub = sharedHub(ROWS)
      const w = hub.window()
      await opened(w)
      const mention = { id: NEW, parent: CALL, content: `See [[id:${LIST}][Camping list]]`, at: AT }
      expect(w.replica.atKey({ made: [mention], texts: [] })).toEqual([])
      expect(w.replica.atKey({ made: [{ ...mention, content: 'Bring the tickets', parent: 'row-private' }], texts: [] })).toEqual([])
      w.become('view')
      await hub.settle()
      await opened(w)
      expect(w.replica.atKey({ made: [{ ...mention, content: 'Bring the tickets' }], texts: [] })).toEqual([])
      expect(hub.mainText(NEW)).toBe('')
    })

    // Backlog #2447: a row made under a block of a shared node takes nothing from tags, which the window answers from this.
    it('knows, asking nothing, that the node and a row its open copy holds are in a shared node, and that a row it never placed is not', async () => {
      const hub = sharedHub(ROWS)
      const w = hub.window()
      await opened(w)
      const asked = { ...w.asked }
      expect(w.replica.inNodeNow('node-trip')).toBe(true)
      expect(w.replica.inNodeNow(PACK)).toBe(true)
      expect(w.replica.inNodeNow('row-private')).toBe(false)
      expect(w.asked).toEqual(asked)
    })

    it('sets a row’s text, which no undo of this window’s typing takes back, and leaves the typing before it its own step', async () => {
      const hub = sharedHub(ROWS)
      const w = hub.window()
      const row = await opened(w)
      row.write(plain('Now call the harbour office'), 4)
      const { endSharedTextStep } = await import('./history/shared-text-step.js')
      const unbind = row.bind(quiet())
      expect(endSharedTextStep(CALL, 'node-trip')).not.toBeNull()
      w.replica.atKey({ made: [], texts: [{ id: CALL, content: 'Now call the harbour' }] })
      expect(row.read()).toEqual(plain('Now call the harbour'))
      expect(hub.mainText(CALL)).toBe('Now call the harbour')
      expect(endSharedTextStep(CALL, 'node-trip')).toBeNull()
      // The one undo step is the typing: the cut stays.
      expect(w.replica.undo('node-trip')).toBe(true)
      expect(row.read().text).toBe('Call the harbour')
      expect(w.replica.undo('node-trip')).toBe(false)
      unbind()
    })
  })
})
