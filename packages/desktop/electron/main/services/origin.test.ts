// Where a block came from (docs/plans/mcp-and-api.md, F6): `:ORIGIN:` for
// text pasted from outside Aleph, a capture from the phone and a row an app
// made through a connection, never for a row you typed; ", edited" at your
// first text edit; `:CHANGED_BY:` for an app's edit of yours, taken by your
// next. Kept in the file and read back, and found by the Origin clause.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME, SOURCE } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { createBlock, updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { pasteRows } from './paste-rows.js'
import { positionAfterLast } from './positions.js'
import { fileCapture } from './quick-capture.js'
import { executeSearchQuery } from './search.js'
import { present } from '@aleph/shared'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-origin-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const you: () => Ctx = () => ({ db, requestOrgSync: () => {} })
const claude: () => Ctx = () => ({ db, requestOrgSync: () => {}, actor: 'Claude' })
const originOf = (id: string) => db.prepare('SELECT origin, changed_by FROM blocks WHERE id = ?').get(id) as { origin: string | null; changed_by: string | null }
const drawerOf = (id: string) => {
  const text = serializeWorkspace(db)
  const at = text.indexOf(`:ID: ${id}`)
  return text.slice(at, text.indexOf(':END:', at))
}
const made = (ctx: Ctx, text: string) => createBlock(ctx, text, null, HOME, positionAfterLast(db, HOME)).block.id

describe('where a block came from', () => {
  it('says nothing for a row you typed, and writes nothing', () => {
    const id = made(you(), 'Typed here')
    expect(originOf(id)).toEqual({ origin: null, changed_by: null })
    expect(drawerOf(id)).not.toContain(':ORIGIN:')
  })

  it('marks text pasted from outside Aleph, and a capture from the phone, but not one from this Mac', () => {
    const pasted = pasteRows(you(), { target: { kind: 'end', parentId: HOME }, payload: null, text: 'From a web page' })
    const id = db.prepare("SELECT id FROM blocks WHERE content = 'From a web page'").pluck().get() as string
    expect(pasted).toBeTruthy()
    expect(originOf(id).origin).toBe('pasted')
    const phone = present(fileCapture(you(), { id: '01a1e700-0000-7000-8000-000000000001', createdAt: Date.now(), content: 'Said on the bus', tags: [], note: '', task: null }, { day: '2026-11-16', id: '01a1e700-0000-7000-8000-000000000001', createdAt: Date.now() }))
    expect(originOf(phone.block.id).origin).toBe('phone')
    const mac = present(fileCapture(you(), { id: '01a1e700-0000-7000-8000-000000000002', createdAt: Date.now(), content: 'Typed in the capture window', tags: [], note: '', task: null }))
    expect(originOf(mac.block.id).origin).toBeNull()
  })

  it("marks a row an app made, an app's edit of yours until your next, and your first edit of its row", () => {
    const theirs = made(claude(), 'Written by Claude')
    expect(originOf(theirs).origin).toBe('mcp Claude')
    // Its own edits of its own row change nothing of where it came from.
    updateBlock(claude(), theirs, 'Rewritten by Claude', null)
    expect(originOf(theirs)).toEqual({ origin: 'mcp Claude', changed_by: null })
    // Your first edit says so, once.
    updateBlock(you(), theirs, 'Rewritten by you', null)
    updateBlock(you(), theirs, 'Rewritten by you again', null)
    expect(originOf(theirs).origin).toBe('mcp Claude, edited')
    // An app's edit of yours marks it until your next edit.
    const yours = made(you(), 'Yours')
    updateBlock(claude(), yours, 'Yours, by Claude', null)
    expect(originOf(yours)).toEqual({ origin: null, changed_by: 'Claude' })
    expect(drawerOf(yours)).toContain(':CHANGED_BY: Claude')
    updateBlock(you(), yours, 'Yours again', null)
    expect(originOf(yours)).toEqual({ origin: null, changed_by: null })
  })

  it('takes a row Claude wrote under its client’s own name for its own (#2283)', () => {
    const id = made({ ...claude(), actor: 'local-agent-mode-aleph-dev' }, 'Written before')
    updateBlock(claude(), id, 'Rewritten by Claude', null)
    expect(originOf(id)).toEqual({ origin: 'mcp local-agent-mode-aleph-dev', changed_by: null })
  })

  it('is written after the times and read back by a load', () => {
    const theirs = made(claude(), 'Written by Claude')
    updateBlock(you(), theirs, 'Edited by you', null)
    const yours = made(you(), 'Yours')
    updateBlock(claude(), yours, 'Yours, by Claude', null)
    expect(drawerOf(theirs)).toMatch(/:ORIGIN: mcp Claude, edited\n/)
    const text = serializeWorkspace(db)
    const againDir = mkdtempSync(join(tmpdir(), 'aleph-origin-again-'))
    const again = openDatabase(againDir)
    try {
      loadWorkspace(again, text)
      expect(again.prepare('SELECT origin FROM blocks WHERE id = ?').pluck().get(theirs)).toBe('mcp Claude, edited')
      expect(again.prepare('SELECT changed_by FROM blocks WHERE id = ?').pluck().get(yours)).toBe('Claude')
    } finally {
      again.close()
      rmSync(againDir, { recursive: true, force: true })
    }
  })

  it('is found by the Origin clause: an app, never edited by you; and Not finds what you typed', async () => {
    const untouched = made(claude(), 'Claude, untouched')
    const edited = made(claude(), 'Claude, edited')
    updateBlock(you(), edited, 'Claude, edited by you', null)
    const typed = made(you(), 'Typed')
    const run = async (filter: Parameters<typeof executeSearchQuery>[2]['filter']) =>
      (await executeSearchQuery(you(), 'origin-probe', { filter })).map((r) => r.block.id)
    const neverEdited = await run({ kind: 'origin', from: 'app', edited: 'no' })
    expect(neverEdited).toContain(untouched)
    expect(neverEdited).not.toContain(edited)
    expect(await run({ kind: 'origin', from: 'app', edited: 'yes' })).toEqual([edited])
    const yours = await run({ kind: 'not', child: { kind: 'origin', from: 'elsewhere' } })
    expect(yours).toContain(typed)
    expect(yours).not.toContain(untouched)
  })
})
