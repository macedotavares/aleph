// Keep it where it is (docs/plans/keep-plain-copies.md, backlog #63): a
// Library node's Delete dialog keeps the node at its home place, its tags
// and its Library entry gone, and leaves a copy with its record at each
// other place. Part 1's check is the first case: what a saved search, a
// list's filter, a field's source, a pin and Recent read after it.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FILE_FORMULA_OPTIONS, formatOrgLink, formulaStoredText, linkPieces, present, type FilterNode } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { dissolveLibraryNode, libraryNodeUsage, undissolveLibraryNode } from './library-dissolve.js'
import { compileQuery, matchBlocks } from './search.js'
import { getPinnedBlocks, pinBlock } from './favorites.js'
import { recentBlocks } from './block-search.js'
import { getBlockProperties } from './block-properties.js'
import { getBlock } from './block-reads.js'
import { getChildren } from './child-rows.js'
import { createBlock } from './block-edits.js'

const STAMP = '[2026-09-26 Sat 09:00]'
const ROOT = '00000000-0000-0000-0000-000000000001'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const HOME = '00000000-0000-0000-0000-000000000008'
const PROPERTIES = '00000000-0000-0000-0000-000000000005'
const ALPHA = 'ee000000-0000-4000-a000-000000000001'
const MEETING = 'ee000000-0000-4000-a000-000000000002'
const CLIENT = 'ee000000-0000-4000-a000-000000000003'
const STATUS = 'ee000000-0000-4000-a000-000000000004'
const HOLDER = 'ee000000-0000-4000-a000-000000000005'
const OWN = 'ee000000-0000-4000-a000-000000000006'
const SHARED = 'ee000000-0000-4000-a000-000000000007'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

// Alpha: a task tagged client, a field of its own, a row of its own and a
// tagged row it shares with the Library; on Home and placed under Holder;
// a meeting's client; mentioned once.
const SOURCE = `* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** TODO Alpha  :client:
${drawer(ALPHA, ':status: Open\n')}**** own child
${drawer(OWN)}**** shared child  :client:
${drawer(SHARED)}*** Holder
${drawer(HOLDER)}**** [[id:${ALPHA}][Alpha]]
*** Meeting
${drawer(MEETING, `:client: [[id:${ALPHA}][Alpha]]\n`)}*** see [[id:${ALPHA}][Alpha]] here
*** about [[id:${OWN}][own child]]
** Library
${drawer(LIBRARY)}** Properties
${drawer(PROPERTIES)}*** client
${drawer(CLIENT, ':TYPE: free\n:MULTI: false\n')}*** status
${drawer(STATUS, ':TYPE: free\n:MULTI: false\n')}`

function withCtx<T>(fn: (ctx: Ctx) => T | Promise<T>, source = SOURCE): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-library-dissolve-'))
  const db = openDatabase(dir)
  return (async () => {
    try {
      loadWorkspace(db, source)
      return await fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })()
}

const contentOf = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string
const inLibrary = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').get(id, LIBRARY) !== undefined
const isTrashed = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined
const tagsOf = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT tag FROM block_tags WHERE block_id = ?').pluck().all(id) as string[]
const fields = (ctx: Ctx, id: string) =>
  getBlockProperties(ctx, id).map((p) => [p.key, p.values.map((v) => (v.refBlockId === null ? v.value : contentOf(ctx, v.refBlockId)))])
const copyUnder = (ctx: Ctx, parent: string) => present(getChildren(ctx, parent).find((c) => c.block.content === 'Alpha'))

async function found(ctx: Ctx, filter: FilterNode): Promise<string[]> {
  const compiled = await compileQuery(ctx, filter)
  return compiled === null ? [] : matchBlocks(ctx, compiled, new Set(), 50).map((m) => contentOf(ctx, m.id))
}

describe('Keep it where it is', () => {
  it('part 1: what a saved search, a list filter, a field source, a pin and Recent read after it', async () => {
    await withCtx(async (ctx) => {
      pinBlock(ctx, ALPHA)
      dissolveLibraryNode(ctx, ALPHA)
      // A saved search, a list's filter and a field's source run one engine:
      // a clause naming the node finds what it found.
      expect((await found(ctx, { kind: 'relation', relation: 'child-of', target: ALPHA })).sort()).toEqual(['own child', 'shared child'])
      expect(await found(ctx, { kind: 'relation', relation: 'links-to', target: ALPHA })).toEqual([`see [[id:${ALPHA}][Alpha]] here`])
      // The tags went, as meant.
      expect(await found(ctx, { kind: 'tag', op: 'has-any', tags: ['client'] })).toEqual(['shared child'])
      // The open question: a value that named it names a plain block now,
      // so a clause on the field finds no holder.
      const value = { type: 'ref', value: 'Alpha', refBlockId: ALPHA } as never
      expect(await found(ctx, { kind: 'property', key: 'client', op: 'eq', values: [value] })).toEqual([])
      // Its pin and Recent keep it.
      expect(getPinnedBlocks(ctx).map((b) => b.block.id)).toEqual([ALPHA])
      expect(recentBlocks(ctx, 20).map((b) => b.block.id)).toContain(ALPHA)
    })
  })

  it('counts the places that take a copy: all but the home', async () => {
    await withCtx((ctx) => {
      expect(libraryNodeUsage(ctx, ALPHA)).toEqual({ places: 2, copies: 1, mentions: 1, values: 1 })
    })
  })

  it('keeps the node at home with its id, rows, field and task box, untagged and out of the Library', async () => {
    await withCtx((ctx) => {
      const receipt = dissolveLibraryNode(ctx, ALPHA)
      expect(isTrashed(ctx, ALPHA)).toBe(false)
      expect(getChildren(ctx, HOME).map((c) => c.block.id)).toContain(ALPHA)
      expect(tagsOf(ctx, ALPHA)).toEqual([])
      expect(inLibrary(ctx, ALPHA)).toBe(false)
      expect(getBlock(ctx, ALPHA).task).toBe('todo')
      expect(fields(ctx, ALPHA)).toEqual([['status', ['Open']]])
      expect(getChildren(ctx, ALPHA).map((c) => c.block.id)).toEqual([OWN, SHARED])
      // Its mentions keep their link; a link to its row still leads there.
      expect(receipt.mentions).toEqual([])
      expect(contentOf(ctx, idByText(ctx, 'see'))).toBe(`see [[id:${ALPHA}][Alpha]] here`)
      expect(isTrashed(ctx, OWN)).toBe(false)
      expect(present(receipt.kept).tags.map((t) => t.tag)).toEqual(['client'])
    })
  })

  it('leaves a copy at each other place, with its record but its tags, and copies of its rows', async () => {
    await withCtx((ctx) => {
      const receipt = dissolveLibraryNode(ctx, ALPHA)
      const copy = copyUnder(ctx, HOLDER)
      expect(receipt.copies).toEqual([{ copyId: copy.block.id, placementId: copy.placement.id, isReference: false }])
      expect(copy.block.id).not.toBe(ALPHA)
      expect(tagsOf(ctx, copy.block.id)).toEqual([])
      expect(inLibrary(ctx, copy.block.id)).toBe(false)
      expect(getBlock(ctx, copy.block.id).task).toBe('todo')
      expect(fields(ctx, copy.block.id)).toEqual([['status', ['Open']]])
      // Its times are the node's.
      expect(getBlock(ctx, copy.block.id).createdAt).toBe(getBlock(ctx, ALPHA).createdAt)
      // Its own row is a copy with a new id; the tagged row it shares is placed.
      const rows = getChildren(ctx, copy.block.id)
      expect(rows.map((r) => r.block.content)).toEqual(['own child', 'shared child'])
      expect(present(rows[0]).block.id).not.toBe(OWN)
      expect(present(rows[1]).block.id).toBe(SHARED)
    })
  })

  it('a home place made with @ becomes the node’s own, so it leaves the Library', async () => {
    await withCtx((ctx) => {
      ctx.db.prepare('UPDATE placements SET is_reference = 1 WHERE block_id = ? AND parent_id = ?').run(ALPHA, HOME)
      const receipt = dissolveLibraryNode(ctx, ALPHA)
      expect(present(receipt.kept).wasReference).toBe(true)
      expect(ctx.db.prepare('SELECT is_reference FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(ALPHA, HOME)).toBe(0)
      expect(inLibrary(ctx, ALPHA)).toBe(false)
    })
  })

  it('a node only rows that stand for it hold goes to the Trash, the rows taking its text', async () => {
    await withCtx((ctx) => {
      ctx.db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id IN (?, ?)').run(ALPHA, HOME, HOLDER)
      const stand = createBlock(ctx, `[[id:${ALPHA}][Alpha]]`, null, HOLDER, 'z0').block.id
      expect(libraryNodeUsage(ctx, ALPHA)).toMatchObject({ places: 1, copies: 0 })
      const receipt = dissolveLibraryNode(ctx, ALPHA)
      expect(receipt.kept).toBeUndefined()
      expect(isTrashed(ctx, ALPHA)).toBe(true)
      expect(contentOf(ctx, stand)).toBe('Alpha')
      expect(contentOf(ctx, idByText(ctx, 'see'))).toBe('see Alpha here')
    })
  })

  it('writes files a load reads back as they are', async () => {
    const text = await withCtx((ctx) => {
      dissolveLibraryNode(ctx, ALPHA)
      return serializeWorkspace(ctx.db)
    })
    expect(await withCtx((ctx) => serializeWorkspace(ctx.db), text)).toBe(text)
  })

  it('undo puts the node, its tags, its Library entry, its places and its value back', async () => {
    await withCtx((ctx) => {
      const before = serializeWorkspace(ctx.db)
      const receipt = dissolveLibraryNode(ctx, ALPHA)
      undissolveLibraryNode(ctx, receipt)
      expect(tagsOf(ctx, ALPHA)).toEqual(['client'])
      expect(inLibrary(ctx, ALPHA)).toBe(true)
      for (const copy of receipt.copies) expect(isTrashed(ctx, copy.copyId)).toBe(true)
      expect(serializeWorkspace(ctx.db)).toBe(before)
    })
  })
})

describe('Delete everywhere’s plain node for a value', () => {
  const valueOf = (ctx: Ctx) =>
    ctx.db
      .prepare('SELECT v.value, v.ref_block_id AS ref FROM block_property_values v JOIN block_properties p ON p.id = v.property_id WHERE p.block_id = ?')
      .get(MEETING) as {
      value: string
      ref: string
    }

  it('holds the label of its own the value showed, which the value follows, and undo puts the label back (#1809)', async () => {
    const source = SOURCE.replace(`:client: [[id:${ALPHA}][Alpha]]`, `:client: [[id:${ALPHA}][Our first client]]`)
    await withCtx((ctx) => {
      const before = serializeWorkspace(ctx.db)
      expect(valueOf(ctx).value).toBe('Our first client')
      const receipt = dissolveLibraryNode(ctx, ALPHA, true)
      const value = valueOf(ctx)
      expect(contentOf(ctx, value.ref)).toBe('Our first client')
      expect(value.value).toBe('')
      expect(fields(ctx, MEETING)).toEqual([['client', ['Our first client']]])
      undissolveLibraryNode(ctx, receipt)
      expect(valueOf(ctx)).toEqual({ value: 'Our first client', ref: ALPHA })
      expect(serializeWorkspace(ctx.db)).toBe(before)
    }, source)
  })

  it('holds a code block’s label, its first line, when the value follows the node (#1810)', async () => {
    await withCtx((ctx) => {
      ctx.db.prepare("UPDATE blocks SET kind = 'code', content = ? WHERE id = ?").run('first line\n  * an item\nlast line\n', ALPHA)
      expect(valueOf(ctx).value).toBe('')
      const before = serializeWorkspace(ctx.db)
      const receipt = dissolveLibraryNode(ctx, ALPHA, true)
      const value = valueOf(ctx)
      expect(contentOf(ctx, value.ref)).toBe('first line')
      expect(value.value).toBe('')
      undissolveLibraryNode(ctx, receipt)
      expect(valueOf(ctx)).toEqual({ value: '', ref: ALPHA })
      expect(serializeWorkspace(ctx.db)).toBe(before)
    })
  })

  // Backlog #1850: a label whose characters form Org's markup becomes text
  // that reads as the label did, its markers as written.
  it('leaves a mention and a label of the value’s own whose characters form markup reading as the label did', async () => {
    const source = SOURCE.replace(`:client: [[id:${ALPHA}][Alpha]]`, `:client: ${formatOrgLink(ALPHA, 'C++ vs +C+')}`).replace(
      `*** see [[id:${ALPHA}][Alpha]] here`,
      `*** see ${formatOrgLink(ALPHA, 'a *starred* word')} here`,
    )
    await withCtx((ctx) => {
      const before = serializeWorkspace(ctx.db)
      const see = idByText(ctx, 'see')
      const receipt = dissolveLibraryNode(ctx, ALPHA, true)
      expect(linkPieces(contentOf(ctx, see))).toEqual([{ kind: 'text', text: 'see a *starred* word here', em: [] }])
      expect(linkPieces(contentOf(ctx, valueOf(ctx).ref))).toEqual([{ kind: 'text', text: 'C++ vs +C+', em: [] }])
      undissolveLibraryNode(ctx, receipt)
      expect(serializeWorkspace(ctx.db)).toBe(before)
    }, source)
  })

  it('holds a formula’s name and a code block’s first line as written, when the value follows the node (#1850)', async () => {
    const nodes = [
      ['formula', formulaStoredText('+C+ =1', FILE_FORMULA_OPTIONS), '+C+'],
      ['code', '*ptr* = x\nmore\n', '*ptr* = x'],
    ] as const
    for (const [kind, content, shown] of nodes) {
      await withCtx((ctx) => {
        ctx.db.prepare('UPDATE blocks SET kind = ?, content = ? WHERE id = ?').run(kind, content, ALPHA)
        dissolveLibraryNode(ctx, ALPHA, true)
        expect(linkPieces(contentOf(ctx, valueOf(ctx).ref)), kind).toEqual([{ kind: 'text', text: shown, em: [] }])
      })
    }
  })
})

function idByText(ctx: Ctx, start: string): string {
  return ctx.db.prepare("SELECT id FROM blocks WHERE content LIKE ? || '%' ORDER BY rowid LIMIT 1").pluck().get(start) as string
}
