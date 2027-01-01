// A Tana export in a workspace's files, new and in use
// (docs/plans/tana-import.md): what Aleph's own load reads back from them.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DAYS_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, dayBlockId, present } from '@aleph/shared'
import { readTanaFull, type TanaSource } from '@aleph/import'
import { joinFolder } from '@aleph/org'
import { fullJson } from '../../../import/src/fixtures/full-json.js'
import { openMemoryDatabase } from './db/index.js'
import { emptyWorkspace, importTanaInto, type ImportResult } from './import-workspace.js'
import { loadWorkspace } from './org-sync/load.js'
import { render, same, withIndex, type Files } from './outside-write.js'
import type { Ctx } from './services/context.js'
import { createBlock } from './services/block-edits.js'
import { createPropertyDefinition } from './services/property-definitions.js'
import { executeSearchQuery } from './services/search.js'
import { getSearchQuery } from './services/search-queries.js'
import { addTag } from './services/tag-edits.js'
import { addTagProperty } from './services/tag-schema.js'

const ZONE = 'Europe/Lisbon'
const FIXTURE = fileURLToPath(new URL('../../../import/src/fixtures/studio.tif.json', import.meta.url))
const studio: TanaSource = { name: 'studio.tif.json', text: readFileSync(FIXTURE, 'utf8'), key: 'studio' }

const source = (contents: unknown, key = 'small'): TanaSource => ({
  name: `${key}.tif.json`,
  text: JSON.stringify({ version: 'TanaIntermediateFile V2.1', contents }),
  key,
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T12:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
})

/** The texts under a node, in order, structure left out. */
function under(ctx: Ctx, id: string): string[] {
  return ctx.db
    .prepare('SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.kind IS NULL ORDER BY p.position')
    .pluck()
    .all(id) as string[]
}

const idOf = (ctx: Ctx, text: string): string => ctx.db.prepare('SELECT id FROM blocks WHERE content = ?').pluck().get(text) as string

function valuesOf(ctx: Ctx, node: string): Record<string, string[]> {
  const rows = ctx.db
    .prepare(
      `SELECT d.content AS name, COALESCE(r.content, v.value) AS value FROM block_properties bp
         JOIN blocks d ON d.id = bp.property_id JOIN block_property_values v ON v.property_id = bp.id LEFT JOIN blocks r ON r.id = v.ref_block_id
        WHERE bp.block_id = ? ORDER BY bp.rowid, v.position`,
    )
    .all(node) as Array<{ name: string; value: string }>
  const byName: Record<string, string[]> = {}
  for (const { name, value } of rows) (byName[name] ??= []).push(value)
  return byName
}

describe('a Tana export in a new workspace', () => {
  let made: ImportResult | null = null
  const result = (): ImportResult => (made ??= importTanaInto(emptyWorkspace(ZONE), [studio], { asHome: true }))

  it('reads back as nodes, places, values and tags, and a save leaves the files as they are', () => {
    const { files, nodes } = result()
    expect(nodes).toBeGreaterThan(50)
    withIndex(files, (ctx) => {
      expect(same(render(ctx.db), files)).toBe(true)
      expect(under(ctx, HOME_BLOCK_ID)).toEqual(expect.arrayContaining(['Harbour meeting', 'Inbox', 'Loose root']))
      const regatta = ctx.db.prepare("SELECT id FROM blocks WHERE content LIKE 'Plan the %'").pluck().get() as string
      expect(valuesOf(ctx, regatta)).toEqual({
        Status: ['Active'],
        Budget: ['1200.5'],
        Due: ['<2026-10-20 Tue>'],
        Lead: ['Ada Finch'],
        Paid: ['true'],
        Kit: ['Bring glue', 'Bring string'],
      })
      expect(ctx.db.prepare('SELECT tag FROM block_tags WHERE block_id = ? AND implied = 0').pluck().all(regatta)).toEqual(['project'])
    })
  })

  it('adds nothing of a tag’s Template to a node that hadn’t it', () => {
    withIndex(result().files, (ctx) => {
      const regatta = ctx.db.prepare("SELECT id FROM blocks WHERE content LIKE 'Plan the %'").pluck().get() as string
      expect(under(ctx, regatta).filter((t) => ['Goals', 'Risks', 'Log'].includes(t))).toEqual(['Goals'])
      expect(under(ctx, dayBlockId(2026, 10, 13))).toHaveLength(2)
    })
  })

  it('leaves no empty node behind a link: each day a text names is in the Calendar', () => {
    withIndex(result().files, (ctx) => {
      expect(ctx.db.prepare("SELECT COUNT(*) FROM blocks WHERE content = '' AND kind IS NULL").pluck().get()).toBe(0)
      expect(ctx.db.prepare('SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').get(dayBlockId(2026, 10, 15), LIBRARY_BLOCK_ID)).toBeUndefined()
    })
  })

  it('reads a file written by hand, with labels for ids', () => {
    const { files } = importTanaInto(
      emptyWorkspace(ZONE),
      [
        source({
          schema: {
            children: [
              {
                type: 'supertag',
                uid: 'boat',
                name: 'boat',
                inlineNodes: { l: { type: 'fieldDefinition', uid: 'len', name: 'Length', dataType: 'number' } },
                children: [{ type: 'field', field: { uid: 'len' }, values: [] }],
              },
            ],
          },
          workspace: {
            children: [
              { uid: 'dory', name: 'Dory', tags: [{ uid: 'boat' }], children: [{ type: 'field', field: { uid: 'len' }, values: [4] }] },
              { name: 'Sail [[dory]]' },
            ],
          },
        }),
      ],
      { asHome: true },
    )
    withIndex(files, (ctx) => {
      expect(valuesOf(ctx, idOf(ctx, 'Dory'))).toEqual({ Length: ['4'] })
      expect(under(ctx, HOME_BLOCK_ID)[1]).toMatch(/^Sail \[\[id:[^\]]+\]\[Dory\]\]$/u)
    })
  })

  it('files a node by the day it was made, where Tana’s full JSON says', () => {
    const made = Date.UTC(2024, 2, 5, 9)
    const { files } = importTanaInto(emptyWorkspace(ZONE), [source({ library: { children: [{ id: 'old', name: 'Old oar' }] } })], {
      asHome: true,
      full: { dates: new Map([['old', made]]), searches: new Map() },
    })
    expect(files.org.get('library/2024-03.org')).toContain('* Old oar\n')
  })

  it('refuses a file of another format and changes nothing', () => {
    expect(() => importTanaInto(emptyWorkspace(ZONE), [{ name: 'a.json', text: '{"docs":[]}', key: 'a' }], { asHome: true })).toThrow(
      /pick Tana Intermediate Format 2\.1/u,
    )
  })
})

describe('a Tana search, with Tana’s full JSON', () => {
  const field = (id: string, name: string, dataType?: string) => ({ id, type: 'fieldDefinition', name, ...(dataType === undefined ? {} : { dataType }) })
  const boat = (id: string, name: string, done: boolean, children: object[] = []) => ({ id, name, isDone: done, tags: [{ id: 'boat' }], children })
  const value = (id: string, ...values: unknown[]) => ({ type: 'field', field: { id }, values })
  const search = (id: string, name: string) => ({ id, name, type: 'search' })
  const tif = source({
    workspace: {
      id: 'home',
      children: [
        {
          id: 'harbour',
          name: 'Harbour',
          children: [
            search('inHarbour', 'Here'),
            boat('dory', 'Dory', false, [value('len', '4'), value('state', 'Afloat'), value('due', '2026-10-13')]),
            boat('skiff', 'Skiff', true, [value('len', '6'), value('state', 'Sunk'), value('crew', { isRef: true, id: 'ada' })]),
          ],
        },
        boat('punt', 'Punt', false, [value('len', '9')]),
        { id: 'ada', name: 'Ada', children: [search('hers', 'Her boats'), { id: 'oars', name: 'Her oars' }] },
        ...['open', 'long', 'stated', 'either', 'unstated'].map((id) => search(id, id)),
      ],
    },
    schema: {
      children: [
        { id: 'boat', type: 'supertag', name: 'Boat' },
        field('len', 'Length', 'number'),
        field('due', 'Due', 'date'),
        field('crew', 'Crew'),
        { ...field('state', 'State', 'options'), inlineNodes: { a: { id: 'afloat', name: 'Afloat' }, b: { id: 'sunk', name: 'Sunk' } } },
      ],
    },
  })
  const full = readTanaFull(
    'tana.json',
    fullJson([], {
      inHarbour: ['PARENTS DESCENDANTS', { ref: 'boat' }],
      hers: [{ key: 'crew', of: ['PARENT'] }],
      open: [{ ref: 'boat' }, 'NOT DONE'],
      long: [{ key: 'GT', of: [{ key: 'len', of: ['5'] }] }],
      stated: [{ key: 'state', of: [{ ref: 'afloat' }, { ref: 'sunk' }] }],
      either: [{ ref: 'boat' }, { key: 'OR', of: ['DONE', { key: 'due', of: [{ date: '2026-10' }] }] }],
      unstated: [{ ref: 'boat' }, { key: 'state', of: ['Not Set'] }],
    }),
  )

  it('finds here what it looked for there', async () => {
    const { files } = importTanaInto(emptyWorkspace(ZONE), [tif], { asHome: true, full })
    const db = openMemoryDatabase()
    try {
      loadWorkspace(db, joinFolder(files.org).text)
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      const found = async (name: string): Promise<string[]> => {
        const id = idOf(ctx, name)
        return (await executeSearchQuery(ctx, id, present(getSearchQuery(ctx, id)))).map((r) => r.block.content).sort()
      }
      expect(await found('Here')).toEqual(['Dory', 'Skiff'])
      expect(await found('Her boats')).toEqual(['Skiff'])
      expect(await found('open')).toEqual(['Dory', 'Punt'])
      expect(await found('long')).toEqual(['Punt', 'Skiff'])
      expect(await found('stated')).toEqual(['Dory', 'Skiff'])
      expect(await found('either')).toEqual(['Dory', 'Skiff'])
      expect(await found('unstated')).toEqual(['Punt'])
    } finally {
      db.close()
    }
  })

  it('keeps its conditions in the file, where a save leaves them', () => {
    const { files } = importTanaInto(emptyWorkspace(ZONE), [tif], { asHome: true, full })
    expect(files.org.get('home.org')).toContain(
      ':QUERY: {"filter":{"kind":"all","children":[{"kind":"tag","op":"has-any","tags":["boat"]},{"kind":"not","child":{"kind":"task","state":"done"}}]}}',
    )
  })
})

describe('a Tana export in a workspace in use', () => {
  /** A workspace with a row, a day, a tag of the same name and a property it shares. */
  function inUse(): Files {
    const made = withIndex(emptyWorkspace(ZONE), (ctx) => {
      createBlock(ctx, 'My own row', null, HOME_BLOCK_ID, 'a1')
      const budget = createPropertyDefinition(ctx, 'Budget', 'number', false)
      const row = createBlock(ctx, 'Shed', null, HOME_BLOCK_ID, 'a2')
      addTag(ctx, row.block.id, 'project')
      addTagProperty(ctx, 'project', budget.id)
      return render(ctx.db)
    })
    return withIndex(made, (ctx) => render(ctx.db))
  }

  it('stands under one node, joins the tag and the property, and leaves every line there was', () => {
    const before = inUse()
    const { files } = importTanaInto(before, [studio], { asHome: false })
    withIndex(files, (ctx) => {
      expect(under(ctx, HOME_BLOCK_ID)).toEqual(['My own row', 'Shed', 'Paper boats'])
      expect(ctx.db.prepare("SELECT COUNT(*) FROM blocks WHERE content IN ('project', 'Budget')").pluck().get()).toBe(2)
      expect(
        ctx.db
          .prepare("SELECT d.content FROM tag_properties t JOIN blocks d ON d.id = t.property_id WHERE t.tag = 'project' ORDER BY t.position")
          .pluck()
          .all(),
      ).toEqual(['Budget', 'Status', 'Due', 'Lead', 'Paid'])
      expect(under(ctx, idOf(ctx, 'Shed'))).toEqual([])
    })
    for (const line of (before.org.get('home.org') ?? '').split('\n')) expect(files.org.get('home.org')).toContain(line)
  })

  it('adds to a day after what the day holds', () => {
    const first = importTanaInto(
      emptyWorkspace(ZONE),
      [source({ workspace: { children: [{ type: 'journalPart', date: '2026-10-13', granularity: 'day', children: [{ name: 'Mine' }] }] } }, 'one')],
      { asHome: true },
    )
    const { files } = importTanaInto(first.files, [studio], { asHome: false })
    withIndex(files, (ctx) => {
      expect(under(ctx, dayBlockId(2026, 10, 13))[0]).toBe('Mine')
      expect(under(ctx, dayBlockId(2026, 10, 13))).toHaveLength(3)
      expect(ctx.db.prepare('SELECT COUNT(*) FROM placements WHERE parent_id = ?').pluck().get(DAYS_BLOCK_ID)).toBe(1)
    })
  })

  it('refuses an export it holds already', () => {
    const { files } = importTanaInto(emptyWorkspace(ZONE), [studio], { asHome: true })
    expect(() => importTanaInto(files, [studio], { asHome: false })).toThrow(/imported before/u)
  })

  it('refuses files that aren’t as Aleph writes them', () => {
    const before = inUse()
    const org = new Map(before.org)
    org.set('home.org', `${org.get('home.org') ?? ''}* Typed in Emacs\n`)
    expect(() => importTanaInto({ ...before, org }, [studio], { asHome: false })).toThrow(/aren’t as Aleph writes them/u)
  })
})
