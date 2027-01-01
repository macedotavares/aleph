// The labels that wait for a rename to end, kept in the index (`labels_waiting`, #2427): a typed rename writes the table
// when its first save sets the wait and when its end clears it, and nothing between; a wait a crash left is read by the
// next connection's first read, and follows when the session opens (`settleLeftTyping`).

import { dirname } from 'node:path'
import type { Database } from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { withIndex } from '../../../test-support/with-index.js'
import { openDatabase } from '../db/index.js'
import { updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { deferredLabelsFrom, settleLabels, settleLeftTyping } from './labels.js'
import { previewOutlineEdit } from './outline-edit.js'

const STAMP = '[2026-10-06 Tue 10:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const LIST = 'lw000000-0000-4000-a000-000000000001'
const NOTE = 'lw000000-0000-4000-a000-000000000002'
const OTHER = 'lw000000-0000-4000-a000-000000000003'
const link = (label: string) => `[[id:${LIST}][${label}]]`

/** "Harbour list", linked by its name from a note. */
const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  `*** Harbour list\n${drawer(LIST)}` +
  `*** Take ${link('Harbour list')} along\n${drawer(NOTE)}` +
  `*** Another row\n${drawer(OTHER)}`

const text = (db: Database, id: string) => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string
const waiting = (db: Database) => db.prepare('SELECT id, from_text, scope, up_to FROM labels_waiting').all()

/** Every write to `labels_waiting` on `ctx`'s connection from now, read when called. */
function tableWrites(ctx: Ctx): () => string[] {
  ctx.db.exec('CREATE TEMP TABLE wait_writes (what TEXT)')
  for (const event of ['INSERT', 'UPDATE', 'DELETE']) {
    ctx.db.exec(`CREATE TEMP TRIGGER wait_writes_${event} AFTER ${event} ON main.labels_waiting BEGIN INSERT INTO wait_writes VALUES ('${event}'); END`)
  }
  return () => ctx.db.prepare('SELECT what FROM wait_writes ORDER BY rowid').pluck().all() as string[]
}

/** A typing save of `words`, as the window's editor makes one. */
const typing = (ctx: Ctx, words: string) => updateBlock(ctx, LIST, words, null, { labels: 'later' })

describe('the labels that wait for a rename to end, in the index', () => {
  it('are written when a typed rename of five letters sets its wait and when its end clears it, and at no save between', () => {
    withIndex(SOURCE, (ctx) => {
      const writes = tableWrites(ctx)
      let typed = 'Harbour list'
      for (const letter of ', Nor') {
        typed += letter
        typing(ctx, typed.trimEnd())
      }
      expect(writes()).toEqual(['INSERT'])
      expect(waiting(ctx.db)).toEqual([{ id: LIST, from_text: 'Harbour list', scope: 'all', up_to: null }])
      settleLabels(ctx, LIST)
      expect(writes()).toEqual(['INSERT', 'DELETE'])
      expect(text(ctx.db, NOTE)).toBe(`Take ${link('Harbour list, Nor')} along`)
      expect(waiting(ctx.db)).toEqual([])
    })
  })

  it('left by a crash, are read by the next connection and follow as the session opens', () => {
    withIndex(SOURCE, (ctx) => {
      typing(ctx, 'Harbour list, N')
      typing(ctx, 'Harbour list, North')
      // The process ends here, before the edit's end; the next one opens the index again.
      const db = openDatabase(dirname(ctx.db.name))
      try {
        expect(deferredLabelsFrom(db, LIST)).toBe('Harbour list')
        expect(text(db, NOTE)).toBe(`Take ${link('Harbour list')} along`)
        settleLeftTyping({ db, requestOrgSync: () => {} })
        expect(text(db, NOTE)).toBe(`Take ${link('Harbour list, North')} along`)
        expect(waiting(db)).toEqual([])
      } finally {
        db.close()
      }
    })
  })

  it('go back with a write read ahead and rolled back, and wait as they did', () => {
    withIndex(SOURCE, (ctx) => {
      typing(ctx, 'Harbour list, N')
      // A gesture read ahead writes the renamed row, which takes its wait and relabels, and is rolled back.
      const before = text(ctx.db, LIST)
      previewOutlineEdit(ctx, { ops: [{ kind: 'text', blockId: LIST, content: 'Harbour list, Nor', before, at: Date.now() }] }, [null])
      expect(text(ctx.db, NOTE)).toBe(`Take ${link('Harbour list')} along`)
      expect(deferredLabelsFrom(ctx.db, LIST)).toBe('Harbour list')
      expect(waiting(ctx.db)).toEqual([{ id: LIST, from_text: 'Harbour list', scope: 'all', up_to: null }])
      // Its end follows from the name before the typing, once.
      settleLabels(ctx, LIST)
      expect(text(ctx.db, NOTE)).toBe(`Take ${link('Harbour list, N')} along`)
      expect(waiting(ctx.db)).toEqual([])
    })
  })
})
