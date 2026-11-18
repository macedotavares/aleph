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
import type { FieldAddress } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { addPropertyValue, createBlock, getBlockProperties, rebindPropertyValueRef } from './blocks.js'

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
    expect(() => rebindPropertyValueRef(ctx(), own.value, own.node, 'https://morphineband.com')).toThrow()
    expect(refOf(own.value)).toBe(picked.node)
  })
})
