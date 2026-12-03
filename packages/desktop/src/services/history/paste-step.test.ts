// A paste's step in the undo history (#1293): a paste that lands a row is a
// step its undo takes back; one whose every row the main process refused
// changed nothing, and leaves no step, so the next undo takes the step
// before it.

import type { PastedRows, PasteReceipt } from '@aleph/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { historyStore } from './history-store.js'
import { RecordedLocalDataService } from './recorded-data-service.js'
import type { LocalDataService } from '../local-data-service.js'

const EARLIER: PasteReceipt = { created: [{ blockId: 'earlier', placementId: 'p-earlier' }], placed: [], restored: [], replaced: null, tagBlocks: [] }
const LANDED: PasteReceipt = { created: [{ blockId: 'landed', placementId: 'p-landed' }], placed: [], restored: [], replaced: 'empty', tagBlocks: [] }
const NOTHING: PasteReceipt = { created: [], placed: [], restored: [], replaced: null, tagBlocks: [] }

const pasted = (receipt: PasteReceipt, refused: number): PastedRows => ({
  rows: receipt.created,
  headingPlacements: receipt.created.map((r) => r.placementId),
  sourcePlacements: [],
  lastBlockId: receipt.created.at(-1)?.blockId ?? null,
  refused,
  receipt,
})

let answer: PastedRows
let undone: unknown[]
let recorded: RecordedLocalDataService

beforeEach(() => {
  undone = []
  // The main process as the history sees it: a paste answers `answer`, an undo of one is kept.
  const raw = new Proxy({} as LocalDataService, {
    get:
      (_, prop) =>
      (...args: unknown[]) => {
        if (prop === 'undoPasteRows') undone.push(args[0])
        return Promise.resolve(prop === 'pasteRows' ? answer : undefined)
      },
  })
  historyStore.clear()
  historyStore.setRawService(raw)
  recorded = new RecordedLocalDataService(raw)
  historyStore.run({ kind: 'pasteRows', receipt: EARLIER })
})

const paste = () =>
  historyStore.batch('paste-rows', () => recorded.pasteRows({ target: { kind: 'replace', placementId: 'p-empty' }, payload: null, text: 'a row' }), null)

describe('a paste in the undo history', () => {
  it('is a step when a row lands, which the next undo takes back', async () => {
    answer = pasted(LANDED, 0)
    await paste()
    await historyStore.undo()
    expect(undone).toEqual([LANDED])
  })

  it('leaves no step when every row was refused, so the next undo takes the step before it', async () => {
    answer = pasted(NOTHING, 1)
    await paste()
    await historyStore.undo()
    expect(undone).toEqual([EARLIER])
  })
})
