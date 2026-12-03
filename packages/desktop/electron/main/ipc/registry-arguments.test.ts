// The registry checks a past version's id before its handler runs (S5).

import Database from 'better-sqlite3'
import { describe, expect, it, vi } from 'vitest'
import { HANDLERS } from './registry.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

describe('history_open', () => {
  it('refuses an id that is not 40 hexadecimal characters, and passes a full one on', () => {
    const db = new Database(':memory:')
    const ctx = { db, requestOrgSync: () => {} }
    const open = HANDLERS['history_open']
    if (open === undefined) throw new Error('history_open is not registered')
    for (const commit of ['--output=/tmp/x', '-r', 'HEAD', 'abc', 'g'.repeat(40)]) {
      expect(() => open(ctx, { commit, blockId: 'b' })).toThrow(/InvalidInput: .*commit id/)
    }
    // No history is open in this context, so a good call answers null: it got past the check.
    expect(open(ctx, { commit: 'a'.repeat(40), blockId: 'b' })).toBeNull()
    db.close()
  })
})
