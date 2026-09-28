import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { historyStore } from './history-store.js'
import {
  attachToTextEdit,
  beginTextEdit,
  flushTextEdit,
  rebaseTextEdit,
  settleTextEdit,
  untrackTextEdits,
  updateTextEdit,
} from './text-edit-coalesce.js'
import type { LocalDataService } from '../local-data-service.js'

function fakeService(): LocalDataService {
  // Only methods that the typed Commands ever invoke need to be real fns;
  // the rest stay as no-ops cast through `any` so we don't hand-stub 30+ methods.
  return new Proxy({} as LocalDataService, {
    get: () => vi.fn().mockResolvedValue(undefined),
  })
}

describe('text-edit coalescing', () => {
  beforeEach(() => {
    historyStore.clear()
    historyStore.setRawService(fakeService())
  })

  afterEach(() => {
    flushTextEdit()
  })

  it('coalesces an entire focus session into one updateBlock command', async () => {
    beginTextEdit('block-1', 'hello')
    updateTextEdit('block-1', 'hello w')
    updateTextEdit('block-1', 'hello world')
    flushTextEdit()

    const undoSpy = vi.spyOn(historyStore as any, 'replay')
    await historyStore.undo()
    expect(undoSpy).toHaveBeenCalledTimes(1)
    const args = undoSpy.mock.calls[0] as unknown as [Array<Record<string, unknown>>, string]
    const [commands, dir] = args
    expect(dir).toBe('undo')
    expect(commands).toHaveLength(1)
    expect(commands[0]).toMatchObject({
      kind: 'updateBlock',
      blockId: 'block-1',
      before: 'hello',
      after: 'hello world',
    })
  })

  it('drops a no-op run where before === after on flush', async () => {
    beginTextEdit('block-1', 'hello')
    updateTextEdit('block-1', 'hello')
    flushTextEdit()

    const replay = vi.spyOn(historyStore as any, 'replay')
    await historyStore.undo()
    expect(replay).not.toHaveBeenCalled()
  })

  it("keeps an untracked block's typing out of history", async () => {
    // A fixed property's draft: only the pick that ends the edit is a step.
    untrackTextEdits('draft-1')
    beginTextEdit('draft-1', '')
    updateTextEdit('draft-1', 'Nope')
    flushTextEdit()

    const replay = vi.spyOn(historyStore as any, 'replay')
    await historyStore.undo()
    expect(replay).not.toHaveBeenCalled()
  })

  it('commits the prior block when focus moves to a new block', () => {
    beginTextEdit('block-1', 'a')
    updateTextEdit('block-1', 'ab')
    // Switching focus mid-typing should commit the first run before opening
    // the second; otherwise Cmd+Z would lose block-1's edits.
    beginTextEdit('block-2', 'x')
    updateTextEdit('block-2', 'xy')
    flushTextEdit()

    // The store should have two batches: one for block-1, one for block-2.
    const past = (historyStore as any).past as { commands: { blockId: string }[] }[]
    expect(past).toHaveLength(2)
    expect(past[0]!.commands[0]!.blockId).toBe('block-1')
    expect(past[1]!.commands[0]!.blockId).toBe('block-2')
  })

  it('commits a run when input arrives for another block', () => {
    // A merge sets the row above's text and fires input there while this
    // row's run is still open.
    beginTextEdit('block-1', 'a')
    updateTextEdit('block-1', 'ab')
    updateTextEdit('block-2', 'xy')
    flushTextEdit()

    const past = (historyStore as any).past as { commands: { blockId: string; after: string }[] }[]
    expect(past).toHaveLength(1)
    expect(past[0]!.commands[0]).toMatchObject({ blockId: 'block-1', after: 'ab' })
  })

  it('settles a run from the row as it stands, before a key acts on it', () => {
    // The pill a mention inserts fires no input: the run still reads the query.
    beginTextEdit('block-1', 'Plans')
    updateTextEdit('block-1', 'Plans @Ra')
    settleTextEdit('block-1', 'Plans [[id:r][Rafael]]')

    const past = (historyStore as any).past as { commands: { before: string; after: string }[] }[]
    expect(past).toHaveLength(1)
    expect(past[0]!.commands[0]).toMatchObject({ before: 'Plans', after: 'Plans [[id:r][Rafael]]' })
  })

  it('measures typing after an undo from the text the undo put back', () => {
    beginTextEdit('block-1', 'Plans for May')
    updateTextEdit('block-1', 'Plans for ')
    flushTextEdit()
    // The undo writes the old text back, with the row still focused.
    rebaseTextEdit('block-1', 'Plans for May')
    updateTextEdit('block-1', 'Plans for May 2027')
    flushTextEdit()

    const past = (historyStore as any).past as { commands: { before: string; after: string }[] }[]
    expect(past[past.length - 1]!.commands[0]).toMatchObject({ before: 'Plans for May', after: 'Plans for May 2027' })
  })

  it("empties a run opened by a step's own text, and keeps a run holding typing", () => {
    // A merge shows the joined text ahead of its write; the write rebases.
    updateTextEdit('block-1', 'milkeggs')
    rebaseTextEdit('block-1', 'milkeggs')
    flushTextEdit()
    expect((historyStore as any).past).toHaveLength(0)

    beginTextEdit('block-2', 'a')
    updateTextEdit('block-2', 'abc')
    rebaseTextEdit('block-2', 'ab')
    flushTextEdit()
    expect((historyStore as any).past[0].commands[0]).toMatchObject({ before: 'a', after: 'abc' })
  })

  it('undoes a node a mention made together with the typing', () => {
    beginTextEdit('block-1', 'Plans')
    attachToTextEdit('block-1', { kind: 'createBlock', blockId: 'node-1' })
    updateTextEdit('block-1', 'Plans [[id:node-1][Lisbon]]')
    flushTextEdit()

    const past = (historyStore as any).past as { commands: { kind: string }[] }[]
    expect(past).toHaveLength(1)
    expect(past[0]!.commands.map((c) => c.kind)).toEqual(['createBlock', 'updateBlock'])
  })
})
