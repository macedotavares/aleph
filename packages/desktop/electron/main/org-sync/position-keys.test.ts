// The loader writes only valid fractional-index keys (TASKS.md, found
// 2026-09-29 by the spec audit): a stub for a link the file never defines
// took `z` plus four uuid characters in the Library, and a definition minted
// from a legacy `:SCHEMA_KEYS:` took `a${n}`, where `a10` sorts before `a2`.
// `positionAfterLast` fell back to a sibling count when it met one.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateKeyBetween } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from './load.js'

const STAMP = '[2026-09-29 Tue 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const PROPERTIES = '00000000-0000-0000-0000-000000000005'
const MISSING_A = 'ffa00000-0000-4000-a000-000000000001'
const MISSING_B = 'ffb00000-0000-4000-a000-000000000002'

const KEYS = Array.from({ length: 12 }, (_, i) => `key${String(i).padStart(2, '0')}`)

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Library\n${drawer(LIBRARY)}` +
  `*** Links to [[id:${MISSING_A}][Alpha]] and [[id:${MISSING_B}][Beta]]\n${drawer('aa000000-0000-4000-a000-000000000001')}` +
  `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}` +
  `*** legacy\n${drawer('bb000000-0000-4000-a000-000000000001', `:SCHEMA_KEYS: ${KEYS.join(', ')}\n`)}` +
  `** Properties\n${drawer(PROPERTIES)}`

function valid(key: string): boolean {
  try {
    generateKeyBetween(key, null)
    return true
  } catch {
    return false
  }
}

describe('the loader writes valid position keys', () => {
  it('for stubs filed in the Library and definitions minted from :SCHEMA_KEYS:', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-keys-'))
    try {
      const db = openDatabase(dir)
      try {
        loadWorkspace(db, SOURCE)
        const keysUnder = (parent: string) =>
          db.prepare('SELECT position FROM placements WHERE parent_id = ? ORDER BY position').pluck().all(parent) as string[]
        for (const key of [...keysUnder(LIBRARY), ...keysUnder(PROPERTIES)]) expect(valid(key), key).toBe(true)
        // The minted definitions keep the drawer's order, the tenth after the ninth.
        const names = db
          .prepare(
            'SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position',
          )
          .pluck()
          .all(PROPERTIES) as string[]
        expect(names.filter(n => n.startsWith('key'))).toEqual(KEYS)
      } finally {
        db.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
