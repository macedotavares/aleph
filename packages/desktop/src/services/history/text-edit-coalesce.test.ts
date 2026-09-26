import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { historyStore } from './history-store.js'
import {
  beginTextEdit,
  flushTextEdit,
  pushSnapshot,
  snapshotActiveTextEdit,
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

  it('uses the snapshot.after as the next run\'s before so post-snapshot keystrokes are not lost', () => {
    beginTextEdit('block-1', 'foo')
    updateTextEdit('block-1', 'foobar')
    const snap = snapshotActiveTextEdit()
    expect(snap).toMatchObject({ before: 'foo', after: 'foobar' })

    // Simulate keystrokes arriving during an async structural action.
    updateTextEdit('block-1', 'foobarbaz')
    flushTextEdit()

    pushSnapshot(snap!)

    const past = (historyStore as any).past as { commands: any[] }[]
    // Two commands recorded: the typing-during-await run AND the snapshot.
    // The snapshot push happens last (caller controls ordering), so it sits
    // at the top of `past`.
    expect(past).toHaveLength(2)
    const top = past[past.length - 1]!.commands[0]
    expect(top).toMatchObject({ before: 'foo', after: 'foobar' })
    const earlier = past[0]!.commands[0]
    expect(earlier).toMatchObject({ before: 'foobar', after: 'foobarbaz' })
  })
})
