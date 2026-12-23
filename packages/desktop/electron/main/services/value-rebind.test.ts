// A field's value bound to another node, as a pick from its suggestions binds
// it (2026-11-18, your Morphine Band page): the value's own node, held by
// nothing else, goes to the Trash, and the pick's undo brings it back as the
// value takes it again. Before, the undo asked for a node in the Trash, was
// refused, and Cmd+Z did nothing.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { LIBRARY_BLOCK_ID, type FieldAddress } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { trashShown } from '../org-sync/trash-render.js'
import type { Ctx } from './context.js'
import { createBlock, updateBlock } from './block-edits.js'
import { addPropertyValue, getBlockProperties, rebindPropertyValueRef } from './block-properties.js'
import { restoreBlock } from './trash.js'
import { rebindValue } from './value-removal.js'

const STAMP = '[2026-11-18 Wed 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `rb000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const PAGE = id(1)
const OTHER = id(2)
const ADDRESS = id(3)

const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Morphine Band', PAGE) +
  h(3, 'Morphine, the album', OTHER) +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'Endereço', ADDRESS, ':TYPE: free\n')

let dir: string
let db: Database
const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-value-rebind-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const fieldOf = (holder: string): FieldAddress => {
  const f = getBlockProperties(ctx(), holder).find((p) => p.propertyId === ADDRESS)
  return { id: f?.id ?? '', blockId: holder, propertyId: ADDRESS }
}

/** A value typed in the holder's field: a node of its own, with no place. */
function typedIn(holder: string, text: string): { node: string; value: string } {
  const node = createBlock(ctx(), text, null, null, '').block.id
  const value = addPropertyValue(ctx(), fieldOf(holder), text, node)
  return { node, value: value.id }
}

const inTrash = (blockId: string) => db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(blockId) !== undefined
const refOf = (valueId: string) => db.prepare('SELECT ref_block_id FROM block_property_values WHERE id = ?').pluck().get(valueId)

describe('a value bound to another node', () => {
  it("puts the value's own node in the Trash, and says so", () => {
    const own = typedIn(PAGE, 'https://morphineband.com')
    const picked = typedIn(OTHER, 'https://morphineband.com/shop')
    expect(rebindPropertyValueRef(ctx(), own.value, picked.node, 'https://morphineband.com/shop')).toEqual({ trashed: own.node })
    expect(inTrash(own.node)).toBe(true)
    expect(refOf(own.value)).toBe(picked.node)
  })

  it('and its undo brings that node back as the value takes it again', () => {
    const own = typedIn(PAGE, 'https://morphineband.com')
    const picked = typedIn(OTHER, 'https://morphineband.com/shop')
    rebindPropertyValueRef(ctx(), own.value, picked.node, 'https://morphineband.com/shop')
    // The picked node is the other page's value too, so the undo trashes nothing.
    expect(rebindPropertyValueRef(ctx(), own.value, own.node, 'https://morphineband.com', true)).toEqual({ trashed: null })
    expect(inTrash(own.node)).toBe(false)
    expect(refOf(own.value)).toBe(own.node)
    expect(inTrash(picked.node)).toBe(false)
    // And the redo puts it back in the Trash.
    expect(rebindPropertyValueRef(ctx(), own.value, picked.node, 'https://morphineband.com/shop')).toEqual({ trashed: own.node })
    expect(refOf(own.value)).toBe(picked.node)
  })

  it('binds to nothing in the Trash unless it is the undo', () => {
    const own = typedIn(PAGE, 'https://morphineband.com')
    const picked = typedIn(OTHER, 'https://morphineband.com/shop')
    rebindPropertyValueRef(ctx(), own.value, picked.node, 'https://morphineband.com/shop')
    expect(() => rebindPropertyValueRef(ctx(), own.value, own.node, 'https://morphineband.com')).toThrow(`NotFound: ${own.node}`)
    expect(refOf(own.value)).toBe(picked.node)
  })
})

// A value typed in its cell and replaced by a pick (your answer of
// 2026-11-20): it goes to the Trash's list as it stood when you entered the
// cell, as a removed value does, and Restore brings it back to the Library.
// The letters typed to find the pick, and a cell entered empty, make no entry.
describe('a typed value a pick replaces', () => {
  const contentOf = (blockId: string) => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(blockId)
  const listed = () => trashShown(db).map((t) => t.id)
  const places = (blockId: string) => db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(blockId)

  /** "Joaquim" in the cell, "arq" typed over it and saved, then the address picked. */
  function pickOverTyped() {
    const own = typedIn(PAGE, 'Joaquim')
    const picked = typedIn(OTHER, 'https://arquivo.pt/morphineband')
    updateBlock(ctx(), own.node, 'arq', null)
    const rebound = rebindValue(ctx(), own.value, picked.node, 'https://arquivo.pt/morphineband', false, { entered: 'Joaquim' })
    return { own, picked, rebound }
  }

  it('is listed in the Trash with the text the cell held when it was entered', () => {
    const { own, picked, rebound } = pickOverTyped()
    expect(rebound).toEqual({ trashed: own.node, replaced: 'arq' })
    expect(refOf(own.value)).toBe(picked.node)
    expect(listed()).toContain(own.node)
    expect(contentOf(own.node)).toBe('Joaquim')
  })

  it('keeps the rows under it, in the Trash whole', () => {
    const own = typedIn(PAGE, 'Joaquim')
    const picked = typedIn(OTHER, 'https://arquivo.pt/morphineband')
    const row = createBlock(ctx(), 'met at the festival', null, own.node, 'a0').block.id
    rebindValue(ctx(), own.value, picked.node, 'https://arquivo.pt/morphineband', false, { entered: 'Joaquim' })
    expect(listed()).toContain(own.node)
    expect(places(row)).toEqual([own.node])
  })

  it('lists nothing for a cell entered empty', () => {
    const own = typedIn(PAGE, '')
    const picked = typedIn(OTHER, 'https://arquivo.pt/morphineband')
    updateBlock(ctx(), own.node, 'arq', null)
    expect(rebindValue(ctx(), own.value, picked.node, 'https://arquivo.pt/morphineband', false, { entered: '' })).toEqual({ trashed: own.node, replaced: null })
    expect(listed()).not.toContain(own.node)
    expect(places(own.node)).toEqual([])
  })

  it('and its undo brings the value back as it was at the pick, its Trash entry gone; the redo lists it again', () => {
    const { own, picked, rebound } = pickOverTyped()
    const back = rebindValue(ctx(), own.value, own.node, 'arq', true, { back: rebound.replaced ?? null })
    expect(back.trashed).toBeNull()
    expect(refOf(own.value)).toBe(own.node)
    expect(inTrash(own.node)).toBe(false)
    expect(listed()).not.toContain(own.node)
    expect(places(own.node)).toEqual([])
    expect(contentOf(own.node)).toBe('arq')
    // The redo.
    expect(rebindValue(ctx(), own.value, picked.node, 'https://arquivo.pt/morphineband', false, { entered: 'Joaquim' })).toEqual({ trashed: own.node, replaced: 'arq' })
    expect(listed()).toContain(own.node)
    expect(contentOf(own.node)).toBe('Joaquim')
  })

  it('keeps the row and the field the replaced value left, and the redo writes them again', () => {
    const fromOf = (node: string) => db.prepare('SELECT value_from FROM trash WHERE block_id = ? AND root_id IS NULL').pluck().get(node)
    const { own, picked, rebound } = pickOverTyped()
    const kept = JSON.stringify({ holderId: PAGE, fieldId: ADDRESS })
    expect(fromOf(own.node)).toBe(kept)
    rebindValue(ctx(), own.value, own.node, 'arq', true, { back: rebound.replaced ?? null })
    expect(fromOf(own.node)).toBeUndefined()
    rebindValue(ctx(), own.value, picked.node, 'https://arquivo.pt/morphineband', false, { entered: 'Joaquim' })
    expect(fromOf(own.node)).toBe(kept)
  })

  it('and Restore from the Trash brings it back to the Library, as a removed value', () => {
    const { own, picked } = pickOverTyped()
    restoreBlock(ctx(), own.node)
    expect(inTrash(own.node)).toBe(false)
    expect(places(own.node)).toEqual([LIBRARY_BLOCK_ID])
    expect(contentOf(own.node)).toBe('Joaquim')
    expect(refOf(own.value)).toBe(picked.node)
  })
})
