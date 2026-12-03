// Shift+Cmd+V of an address (`recordAddressAsClone`): the row holds the
// address, typed as a step of its own, and a clone of the node lands in its
// place (an empty row) or beside it, as one step. An empty row the paste
// takes the place of goes for good, and the paste's undo makes it again as
// the paste found it, empty: the address goes back into it after that
// (aleph-backlog#1262).

import type { PasteReceipt } from '@aleph/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { historyStore } from './history-store.js'
import { recordAddressAsClone, setRawForRecord } from './record.js'
import type { LocalDataService } from '../local-data-service.js'

const ADDRESS = 'aleph://id/ap000000-0000-4000-a000-000000000001'

/** Every row by id, as the main process holds it. */
let rows: Map<string, string>
/** Rows a paste took away, as it took them: an empty one goes for good, and its undo makes it again. */
let taken: Map<string, string>
/** The pastes undone. */
let undone: number

function take(id: string): void {
  const text = rows.get(id)
  if (text === undefined) throw new Error(`no block ${id}`)
  taken.set(id, text)
  rows.delete(id)
}

/** The paste as the main process makes it, and as the recorded service records it. */
function paste(at: 'after' | 'replace', refused = false): () => Promise<boolean> {
  return () => {
    if (refused) return Promise.resolve(false)
    if (at === 'replace') take('row')
    const receipt: PasteReceipt = {
      created: [],
      placed: [{ placementId: 'p-clone', blockId: 'node', parentId: 'home', position: 'a1', isReference: true }],
      restored: [],
      replaced: at === 'replace' ? 'row' : null,
      tagBlocks: [],
    }
    historyStore.run({ kind: 'pasteRows', receipt }, 'node')
    return Promise.resolve(true)
  }
}

/** The main process as the step meets it: a row gone for good has no text to write. */
const service = new Proxy({} as LocalDataService, {
  get(_, prop) {
    const method = String(prop)
    if (method === 'updateBlock') {
      return (id: string, content: string) => {
        if (!rows.has(id)) return Promise.reject(new Error(`no block ${id}`))
        rows.set(id, content)
        return Promise.resolve({})
      }
    }
    if (method === 'undoPasteRows') {
      return (receipt: PasteReceipt) => {
        undone += 1
        const text = receipt.replaced === null ? undefined : taken.get(receipt.replaced)
        if (receipt.replaced !== null && text !== undefined) rows.set(receipt.replaced, text)
        return Promise.resolve()
      }
    }
    if (method === 'redoPasteRows') {
      return (receipt: PasteReceipt) => {
        if (receipt.replaced !== null) take(receipt.replaced)
        return Promise.resolve(receipt)
      }
    }
    return () => Promise.resolve(null)
  },
})

beforeEach(() => {
  historyStore.clear()
  rows = new Map()
  taken = new Map()
  undone = 0
  historyStore.setRawService(service)
  setRawForRecord(service)
})

describe('Paste as Clones of an address', () => {
  it('in an empty row: one undo brings the row back holding the address, and redo takes it again', async () => {
    rows.set('row', ADDRESS)
    expect(await recordAddressAsClone({ blockId: 'row', typed: ADDRESS, before: '' }, 'replace', paste('replace'))).toBe(true)
    expect(rows.has('row')).toBe(false)
    await historyStore.undo()
    expect(rows.get('row')).toBe(ADDRESS)
    await historyStore.redo()
    expect(rows.has('row')).toBe(false)
    await historyStore.undo()
    expect(rows.get('row')).toBe(ADDRESS)
  })

  it('beside a row with text: one undo takes the clone and leaves the address', async () => {
    rows.set('row', `plans ${ADDRESS}`)
    expect(await recordAddressAsClone({ blockId: 'row', typed: `plans ${ADDRESS}`, before: 'plans ' }, 'after', paste('after'))).toBe(true)
    expect(rows.get('row')).toBe('plans ')
    await historyStore.undo()
    expect(rows.get('row')).toBe(`plans ${ADDRESS}`)
    expect(undone).toBe(1)
  })

  it('refused, leaves the address and no step', async () => {
    rows.set('row', ADDRESS)
    expect(await recordAddressAsClone({ blockId: 'row', typed: ADDRESS, before: '' }, 'replace', paste('replace', true))).toBe(false)
    expect(rows.get('row')).toBe(ADDRESS)
    // Nothing to undo: the key moves no step to redo.
    await historyStore.undo()
    expect(historyStore.hasRedo()).toBe(false)
    expect(rows.get('row')).toBe(ADDRESS)
  })
})
