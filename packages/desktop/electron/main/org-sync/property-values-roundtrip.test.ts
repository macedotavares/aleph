// Property values through the org file: save, reload, save again.
//
// docs/plans/o5-value-serialization.md. One `:KEY:` line per value had shipped
// with no test through SQLite (the Rust round trips did not come across). A
// label ending in `]` split into a stray value, one more on every restart. A
// value holding text beside a pill lost the pill on restart, because its
// block had no heading and the drawer carried only a flattened label; and
// typing beside the pill dropped the target's references, because a link
// inside an unplaced block was counted nowhere.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import {
  createBlock,
  getBlock,
  getBlockProperties,
  getReferenceCount,
  rebindPropertyValueRef,
} from '../services/blocks.js'
import { getBlockReferences } from '../services/placements.js'
import { setRowPreview } from '../services/row-preview.js'
import { updateBlock } from '../services/blocks.js'
import { executeSearchQuery } from '../services/search.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const STAMP = '[2026-09-25 Fri 09:00]'
const TRIP = 'cc000000-0000-4000-a000-000000000001'
const FILM = 'cc000000-0000-4000-a000-000000000002'
const WKW = 'cc000000-0000-4000-a000-000000000003'
const LISBON = 'cc000000-0000-4000-a000-000000000004'
const DIRECTOR = 'cc000000-0000-4000-a000-000000000005'
const NY = 'cc000000-0000-4000-a000-0000000000a1'
const SF = 'cc000000-0000-4000-a000-0000000000a2'
const DRAFT = 'cc000000-0000-4000-a000-0000000000a3'

const workspace = (tripDrawer: string, filmDrawer = `:director: [[id:${WKW}][Chen Ka-wing]]`) => `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: ${STAMP}
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:CREATED: ${STAMP}
:END:
*** Trip
:PROPERTIES:
:ID: ${TRIP}
:CREATED: ${STAMP}
${tripDrawer}
:END:
*** In the Mood for Love
:PROPERTIES:
:ID: ${FILM}
:CREATED: ${STAMP}
${filmDrawer}
:END:
*** Chen Ka-wing
:PROPERTIES:
:ID: ${WKW}
:CREATED: ${STAMP}
:END:
*** Lisbon Portugal
:PROPERTIES:
:ID: ${LISBON}
:CREATED: ${STAMP}
:END:
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:CREATED: ${STAMP}
:END:
*** director
:PROPERTIES:
:ID: ${DIRECTOR}
:CREATED: ${STAMP}
:TYPE: free
:MULTI: false
:END:
`

const CITIES = [
  `:city: [[id:${NY}][New York]]`,
  `:city: [[id:${SF}][San Francisco]]`,
  `:city: [[id:${LISBON}][Lisbon Portugal]]`,
].join('\n')
// As Aleph writes them: a later value as `:city+:`, which Org adds to the
// key (docs/plans/emacs-org-file.md); the plain repeat above still reads.
const CITIES_WRITTEN = CITIES.split('\n').map((l, i) => (i === 0 ? l : l.replace(':city:', ':city+:')))

async function withCtx<T>(source: string, fn: (ctx: Ctx) => T | Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-values-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      return await fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** A block's values for one key, as their labels. */
const valuesOf = (ctx: Ctx, blockId: string, key: string) =>
  getBlockProperties(ctx, blockId).find(p => p.key === key)?.values ?? []

const drawerLines = (text: string, key: string) =>
  text.split('\n').filter(l => l.startsWith(`:${key}: `) || l.startsWith(`:${key}+: `))

const parentsOf = (ctx: Ctx, blockId: string) =>
  ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(blockId) as string[]

/** What typing beside the pill does (`handleReifyOnType`): a private block holding both. */
function typeBesidePill(ctx: Ctx) {
  const value = valuesOf(ctx, FILM, 'director')[0]!
  const holder = createBlock(ctx, `Directed by [[id:${WKW}][Chen Ka-wing]]`, null, null, 'a0')
  rebindPropertyValueRef(ctx, value.id, holder.block.id, 'Directed by Chen Ka-wing')
  return holder.block.id
}

const appearsAs = (ctx: Ctx, blockId: string) =>
  getBlockReferences(ctx, blockId, 50, 0, 50, 0, 50, 0, null).appearsAsProperty.map(g => [
    g.propertyName,
    g.entries.map(e => e.block.id),
  ])

describe('values through the org file', () => {
  it('one line per value, labels with spaces, in order, byte-stable', async () => {
    await withCtx(workspace(CITIES), async ctx => {
      const first = serializeWorkspace(ctx.db)
      expect(drawerLines(first, 'city')).toEqual(CITIES_WRITTEN)
      loadWorkspace(ctx.db, first)
      expect(valuesOf(ctx, TRIP, 'city').map(v => v.value)).toEqual(['New York', 'San Francisco', 'Lisbon Portugal'])
      expect(serializeWorkspace(ctx.db)).toBe(first)
    })
  })

  it('reads the legacy space-joined line as separate values', async () => {
    await withCtx(workspace(`:city: [[id:${NY}][New York]] [[id:${SF}][San Francisco]]`), ctx => {
      expect(valuesOf(ctx, TRIP, 'city').map(v => v.value)).toEqual(['New York', 'San Francisco'])
    })
  })

  it('keeps a label ending in ] one value across restarts', async () => {
    await withCtx(workspace(`:note: [[id:${DRAFT}][Q1 [draft]\u200b]]`), ctx => {
      for (let restart = 0; restart < 3; restart += 1) {
        expect(valuesOf(ctx, TRIP, 'note').map(v => v.value)).toEqual(['Q1 [draft]'])
        loadWorkspace(ctx.db, serializeWorkspace(ctx.db))
      }
      // Written the way Org writes such a label.
      expect(drawerLines(serializeWorkspace(ctx.db), 'note')).toEqual([`:note: [[id:${DRAFT}][Q1 [draft]​]]`])
    })
  })

  it('files a hand-written free-text value nowhere', async () => {
    await withCtx(workspace(':mood: calm and rested'), ctx => {
      const value = valuesOf(ctx, TRIP, 'mood')[0]!
      expect(value.value).toBe('calm and rested')
      expect(parentsOf(ctx, value.refBlockId!)).toEqual([])
    })
  })
})

describe('a value holding text beside a pill', () => {
  it('is written on its drawer line and reloads with its pill, unplaced', async () => {
    await withCtx(workspace(CITIES), async ctx => {
      typeBesidePill(ctx)
      const first = serializeWorkspace(ctx.db)
      expect(drawerLines(first, 'director')).toEqual([`:director: Directed by [[id:${WKW}][Chen Ka-wing]]`])
      loadWorkspace(ctx.db, first)
      const value = valuesOf(ctx, FILM, 'director')[0]!
      expect(value.value).toBe('Directed by Chen Ka-wing')
      expect(getBlock(ctx, value.refBlockId!).content).toBe(`Directed by [[id:${WKW}][Chen Ka-wing]]`)
      expect(parentsOf(ctx, value.refBlockId!)).toEqual([])
      expect(serializeWorkspace(ctx.db)).toBe(first)
    })
  })

  it('keeps the target referenced: count, "Appears as", search', async () => {
    await withCtx(workspace(CITIES), async ctx => {
      const before = getReferenceCount(ctx, WKW)
      expect(appearsAs(ctx, WKW)).toEqual([['director', [FILM]]])

      typeBesidePill(ctx)
      expect(getReferenceCount(ctx, WKW)).toBe(before)
      expect(appearsAs(ctx, WKW)).toEqual([['director', [FILM]]])

      loadWorkspace(ctx.db, serializeWorkspace(ctx.db))
      expect(getReferenceCount(ctx, WKW)).toBe(before)
      expect(appearsAs(ctx, WKW)).toEqual([['director', [FILM]]])

      const is = await executeSearchQuery(ctx, 'no-search-node', {
        filter: { kind: 'property', key: 'director', op: 'eq', values: [{ type: 'free', raw: 'Chen Ka-wing', refBlockId: WKW }] },
      })
      expect(is.map(r => r.block.id)).toEqual([FILM])
      const references = await executeSearchQuery(ctx, 'no-search-node', {
        filter: { kind: 'relation', relation: 'references', target: WKW },
      })
      expect(references.map(r => r.block.id)).toContain(FILM)
    })
  })

  it('shared by two values, keeps its id link', async () => {
    await withCtx(workspace(CITIES), async ctx => {
      const holder = typeBesidePill(ctx)
      const trip = getBlockProperties(ctx, TRIP).find(p => p.key === 'city')!
      ctx.db
        .prepare(
          "INSERT INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at) VALUES ('shared', ?, 'x', ?, 9, 0, 0)",
        )
        .run(trip.id, holder)
      expect(drawerLines(serializeWorkspace(ctx.db), 'director')).toEqual([
        `:director: [[id:${holder}][Directed by Chen Ka-wing]]`,
      ])
    })
  })
})

// A web link with a label of its own, as Edit link writes one (2026-11-17):
// its label alone lost the address at the next load, as an attachment's
// did. And a value whose card is off keeps it in a heading of its own under
// its holder (FD5), its drawer line unable to hold it (your answer of
// 2026-11-17).
describe('a value holding a web link', () => {
  it('is written on its drawer line with its address, and reloads with it', async () => {
    await withCtx(workspace(CITIES), async ctx => {
      const value = valuesOf(ctx, TRIP, 'city')[0]!
      updateBlock(ctx, value.refBlockId!, '[[https://example.com/wkw][Chen Ka-wing]]', null)
      const first = serializeWorkspace(ctx.db)
      expect(drawerLines(first, 'city')[0]).toBe(':city: [[https://example.com/wkw][Chen Ka-wing]]')
      loadWorkspace(ctx.db, first)
      const again = valuesOf(ctx, TRIP, 'city')[0]!
      expect(getBlock(ctx, again.refBlockId!).content).toBe('[[https://example.com/wkw][Chen Ka-wing]]')
      expect(serializeWorkspace(ctx.db)).toBe(first)
    })
  })

  it('with its card off, is a heading under its holder, and reloads with its address and its card off', async () => {
    await withCtx(workspace(CITIES), async ctx => {
      const value = valuesOf(ctx, TRIP, 'city')[0]!
      updateBlock(ctx, value.refBlockId!, '[[https://example.com/wkw][Chen Ka-wing]]', null)
      setRowPreview(ctx, value.refBlockId!, false)
      const first = serializeWorkspace(ctx.db)
      expect(drawerLines(first, 'city')[0]).toBe(`:city: [[id:${value.refBlockId}][Chen Ka-wing]]`)
      expect(first).toMatch(new RegExp(`\\*\\*\\*\\* \\[\\[https://example\\.com/wkw\\]\\[Chen Ka-wing\\]\\]\\n:PROPERTIES:\\n:ID: ${value.refBlockId}\\n(?:.*\\n)*?:LINK_PREVIEW: off\\n(?:.*\\n)*?:KIND: value\\n`))
      loadWorkspace(ctx.db, first)
      const again = valuesOf(ctx, TRIP, 'city')[0]!
      expect(again.refBlockId).toBe(value.refBlockId)
      expect(getBlock(ctx, again.refBlockId!)).toMatchObject({ content: '[[https://example.com/wkw][Chen Ka-wing]]', previewOff: true })
      expect(parentsOf(ctx, again.refBlockId!)).toEqual([])
      expect(serializeWorkspace(ctx.db)).toBe(first)
      // Its card back: the heading goes, and the value is a line of its own again.
      setRowPreview(ctx, again.refBlockId!, true)
      expect(drawerLines(serializeWorkspace(ctx.db), 'city')[0]).toBe(':city: [[https://example.com/wkw][Chen Ka-wing]]')
    })
  })
})
