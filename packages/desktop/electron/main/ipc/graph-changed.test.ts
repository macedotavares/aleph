// What every window hears of the writes (EA6,
// docs/plans/ea6-every-write-says-what-it-changed.md): a call's writes as one
// change set when it is done, numbered and naming its window; the writes made
// outside a call in a microtask; nothing for writes that changed nothing; and
// everything after a load. An answer names the last one sent while its call
// ran (`upTo`, `./index.ts`), from `changeSeq`.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { present, type ChangeSet } from '@aleph/shared'
import type { ChangeSetBody } from '../change-sets.js'

const sent: ChangeSet[] = []
vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [{ webContents: { send: (_channel: string, changes: ChangeSet) => sent.push(changes) } }] },
}))

const { asWindow, changeSeq, notifyGraphChanged, onChangeSet, sendChangeSet, sendEverything, sendNodeChange, setChangeSource } = await import('./graph-changed.js')

const body = (blocks: string[]): ChangeSetBody => ({
  blocks,
  lists: [],
  places: [],
  tags: [],
  tagNames: [],
  fields: [],
  refs: [],
  queries: [],
  results: [],
  related: [],
  globals: [],
})

/** A source that drains what the test wrote since the last drain. */
let written: string[] = []
const write = (id: string) => {
  written.push(id)
  notifyGraphChanged()
}

beforeEach(() => {
  sent.length = 0
  written = []
  setChangeSource({
    drain: () => {
      const out = written.length === 0 ? null : body(written)
      written = []
      return out
    },
  })
})

describe('a newer copy of another person’s node', () => {
  it('is told to the windows alone, by the rows and the lists that read differently', () => {
    const heard: unknown[] = []
    const stop = onChangeSet((set) => heard.push(set))
    sendNodeChange({ blocks: ['a'], lists: ['b'] })
    stop()
    expect(sent).toMatchObject([{ from: [], blocks: ['a'], lists: ['b'], places: ['a'], tags: ['a'], fields: ['a'], refs: ['a'], globals: [] }])
    expect(sent[0]?.seq).toBe(changeSeq())
    // No write made it, so the publishing keeper has nothing to release.
    expect(heard).toEqual([])
  })
})

describe('the change sets every window hears', () => {
  it("sends a call's writes as one change set when it is done, naming its window", () => {
    asWindow(7, () => {
      write('a')
      write('b')
      sendChangeSet()
    })
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ from: [7], blocks: ['a', 'b'] })
    const seq = present(sent[0]).seq
    asWindow(8, () => {
      write('c')
      sendChangeSet()
    })
    expect(sent[1]).toMatchObject({ seq: seq + 1, from: [8], blocks: ['c'] })
  })

  it('sends the writes made outside a call in a microtask, naming no window', async () => {
    write('a')
    expect(sent).toHaveLength(0)
    await Promise.resolve()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ from: [], blocks: ['a'] })
  })

  it('sends nothing for a call that wrote nothing, or wrote what was there', async () => {
    asWindow(7, () => { sendChangeSet() })
    // Told of a write the drain finds nothing of.
    asWindow(7, () => {
      notifyGraphChanged()
      sendChangeSet()
    })
    await Promise.resolve()
    expect(sent).toHaveLength(0)
  })

  it('sends a call\'s writes once, though its microtask runs after it', async () => {
    asWindow(7, () => {
      write('a')
      sendChangeSet()
    })
    await Promise.resolve()
    expect(sent).toHaveLength(1)
  })

  it('numbers the last change set sent, for a call\'s answer to name', () => {
    const before = changeSeq()
    asWindow(7, () => { sendChangeSet() })
    // A call that wrote nothing sent nothing: its answer names none.
    expect(changeSeq()).toBe(before)
    asWindow(7, () => {
      write('a')
      sendChangeSet()
    })
    expect(changeSeq()).toBe(before + 1)
    expect(present(sent.at(-1)).seq).toBe(changeSeq())
  })

  it('sends everything after a load, and nothing once the source has gone', async () => {
    sendEverything()
    expect(sent[0]).toMatchObject({ all: true, from: [], blocks: [] })
    setChangeSource(null)
    write('a')
    await Promise.resolve()
    expect(sent).toHaveLength(1)
  })
})

describe('the change sets the main process hears (docs/plans/n4-publish.md, 4.6)', () => {
  it('tells each listener the set the windows were sent, null for everything, and nothing for a call that wrote nothing', () => {
    const heard: Array<ChangeSet | null> = []
    const stop = onChangeSet((set) => heard.push(set))
    try {
      asWindow(7, () => {
        write('a')
        sendChangeSet()
      })
      asWindow(7, () => { sendChangeSet() })
      sendEverything()
      expect(heard).toEqual([sent[0], null])
    } finally {
      stop()
    }
    // Stopped, it hears no more.
    asWindow(7, () => {
      write('b')
      sendChangeSet()
    })
    expect(heard).toHaveLength(2)
  })

  it('logs a listener that throws, and the windows and the other listeners still hear the set', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const heard: Array<ChangeSet | null> = []
    const stops = [
      onChangeSet(() => {
        throw new Error('a listener that fails')
      }),
      onChangeSet((set) => heard.push(set)),
    ]
    try {
      asWindow(7, () => {
        write('a')
        sendChangeSet()
      })
      sendEverything()
      expect(sent).toHaveLength(2)
      expect(heard).toEqual([sent[0], null])
      expect(errors).toHaveBeenCalledTimes(2)
    } finally {
      for (const stop of stops) stop()
      errors.mockRestore()
    }
  })
})
