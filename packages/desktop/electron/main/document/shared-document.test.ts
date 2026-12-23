// A shared node's document (the multiplayer spike, docs/plans/multiplayer-spike.md
// step 4): the seed is the same bytes for the same rows in any order, and its
// room changes with any row's text; another copy's update changes a row and
// names it; and the text outlives a close.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loro } from './loro.js'
import { openSharedDocument, roomOf, seedBytes } from './shared-document.js'

const NODE = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'
const MENTION = '[[id:0190a1b2-c3d4-7e5f-8a9b-000000000001][Camping list]]'
const ROWS = [
  { id: 'row-b', content: `Pack ${MENTION} and maps` },
  { id: 'row-a', content: 'Book the ferry' },
  { id: 'row-c', content: 'Call the harbour office' },
]

let dir = ''
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-shared-doc-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

/** Another copy's edit of `row`: `insert` at `at`, made from `base`. */
function editFrom(base: Uint8Array, row: string, at: number, insert: string): Uint8Array {
  const other = new loro.LoroDoc()
  try {
    other.setPeerId(77n)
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

describe('the seed', () => {
  it('is the same bytes for the same rows in any order, and another room when a row differs', () => {
    const a = seedBytes(ROWS)
    const b = seedBytes([...ROWS].reverse())
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true)
    expect(roomOf(NODE, a)).toBe(roomOf(NODE, b))
    expect(roomOf(NODE, a)).toMatch(new RegExp(`^${NODE}-[0-9a-f]{16}$`))
    const changed = seedBytes(ROWS.map((r) => (r.id === 'row-c' ? { ...r, content: 'Call the harbour master' } : r)))
    expect(roomOf(NODE, changed)).not.toBe(roomOf(NODE, a))
  })

  it('opens two copies on the same room, holding each row as the index stores it', () => {
    const one = openSharedDocument(join(dir, 'one.db'), NODE, ROWS)
    const two = openSharedDocument(join(dir, 'two.db'), NODE, [...ROWS].reverse())
    try {
      expect(one.room).toBe(two.room)
      expect(one.rows()).toEqual(['row-a', 'row-b', 'row-c'])
      for (const row of ROWS) expect(one.rowContent(row.id)).toBe(row.content)
      expect(one.rowContent('row-z')).toBeNull()
    } finally {
      one.close()
      two.close()
    }
  })
})

describe('an update from another copy', () => {
  it('changes the row and names it, and a second take of it names nothing', () => {
    const doc = openSharedDocument(join(dir, 'doc.db'), NODE, ROWS)
    try {
      const update = editFrom(doc.whole(), 'row-b', 0, 'Then ')
      expect(doc.take(update)).toEqual(['row-b'])
      expect(doc.rowContent('row-b')).toBe(`Then Pack ${MENTION} and maps`)
      expect(doc.rowContent('row-a')).toBe('Book the ferry')
      expect(doc.take(update)).toEqual([])
    } finally {
      doc.close()
    }
  })

  it('outlives a close: the text, the room and the relay’s number are there at the next open, whatever the seed', () => {
    const path = join(dir, 'doc.db')
    const first = openSharedDocument(path, NODE, ROWS)
    const room = first.room
    first.take(editFrom(first.whole(), 'row-a', 14, ' on Friday'))
    first.setSeq(3)
    first.close()
    const again = openSharedDocument(path, NODE, [{ id: 'row-a', content: 'Something else' }])
    try {
      expect(again.room).toBe(room)
      expect(again.rowContent('row-a')).toBe('Book the ferry on Friday')
      expect(again.seq()).toBe(3)
    } finally {
      again.close()
    }
  })
})
