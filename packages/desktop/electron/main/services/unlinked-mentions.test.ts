// Unlinked mentions leave out property definitions (TASKS.md, filed
// 2026-09-29): the "Pessoas" search node listed four, two of them the field
// called "pessoas", once under Properties and once as its binding in a
// tag's Fields. A field's name is schema, never a mention of a node.
//
// And a tag's page or a field's page lists none (TASKS.md, 2026-09-30):
// the #projeto page listed every row that says "projeto", and the field's
// page every row that says "pessoas".
//
// And a row filed in the Library and placed elsewhere is listed once, at its
// place (TASKS.md, 2026-10-12): "Northly Rebranding", filed under the
// Library and placed under a day's meeting, came in twice on the Northly
// page, both under the day's path, with badges of 2 and 1.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { linkUnlinkedMention } from './blocks.js'
import { getUnlinkedMentions, mentionsUnlinked } from './placements.js'

const STAMP = '[2026-09-29 Tue 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const PESSOAS = 'aa000000-0000-4000-a000-000000000001'
const NOTE = 'aa000000-0000-4000-a000-000000000002'
const FIELD = 'aa000000-0000-4000-a000-000000000003'
const TAG = 'aa000000-0000-4000-a000-000000000004'
const PROJECT_NOTE = 'aa000000-0000-4000-a000-000000000005'
const MEETING = 'aa000000-0000-4000-a000-000000000006'
const FILED = 'aa000000-0000-4000-a000-000000000007'
const PORTO = 'aa000000-0000-4000-a000-000000000008'
const URL_ROW = 'aa000000-0000-4000-a000-000000000009'

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  `*** Pessoas\n${drawer(PESSOAS)}` +
  `*** Falar com as pessoas da equipa\n${drawer(NOTE)}` +
  `*** O projeto novo\n${drawer(PROJECT_NOTE)}` +
  `*** Porto\n${drawer(PORTO)}` +
  `*** Uma morada\n${drawer(URL_ROW)}` +
  `*** Rever as pessoas  :projeto:\n${drawer(FILED)}` +
  `** Reunião\n${drawer(MEETING)}` +
  `*** [[id:${FILED}][Rever as pessoas]]\n` +
  `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}` +
  `*** projeto\n${drawer(TAG)}` +
  `**** Fields\n${drawer('cc000000-0000-4000-a000-000000000001', ':KIND: fields\n')}` +
  `***** [[ref:${FIELD}][pessoas]]\n` +
  `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}` +
  `*** pessoas\n${drawer(FIELD, ':TYPE: free\n')}`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-unlinked-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('unlinked mentions', () => {
  it('list a row that names the node, and no field of that name', () => {
    withCtx((ctx) => {
      const { entries, total } = getUnlinkedMentions(ctx, PESSOAS, 50, 0)
      expect(entries.map(e => e.block.id).sort()).toEqual([NOTE, FILED].sort())
      expect(total).toBe(2)
    })
  })

  it('list a row filed in the Library once, at its place outside it', () => {
    withCtx((ctx) => {
      const { entries } = getUnlinkedMentions(ctx, PESSOAS, 50, 0)
      const filed = entries.filter(e => e.block.id === FILED)
      expect(filed.map(e => e.placement.parentId)).toEqual([MEETING])
    })
  })

  it('list none on a tag page', () => {
    withCtx((ctx) => {
      expect(getUnlinkedMentions(ctx, TAG, 50, 0)).toEqual({ entries: [], total: 0 })
    })
  })

  it('list none on a field page', () => {
    withCtx((ctx) => {
      expect(getUnlinkedMentions(ctx, FIELD, 50, 0)).toEqual({ entries: [], total: 0 })
    })
  })
})

describe('a pause reads unlinked mentions again', () => {
  // EA9 (docs/plans/ea9-semantic-index-by-change.md, §4): only when a block
  // the writes named is a mention now, or is the page, whose names it looks for.
  it('when a named block says one of the page’s names, or is the page', () => {
    withCtx((ctx) => {
      expect(mentionsUnlinked(ctx, PESSOAS, [NOTE])).toBe(true)
      expect(mentionsUnlinked(ctx, PESSOAS, [PESSOAS])).toBe(true)
      expect(mentionsUnlinked(ctx, PESSOAS, [PROJECT_NOTE, MEETING])).toBe(false)
      expect(mentionsUnlinked(ctx, PESSOAS, [])).toBe(false)
      // A tag's page lists none, whatever the writes named.
      expect(mentionsUnlinked(ctx, TAG, [PROJECT_NOTE])).toBe(false)
      // A block linking the page is no unlinked mention.
      ctx.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(`Falar com as [[id:${PESSOAS}][pessoas]]`, NOTE)
      expect(mentionsUnlinked(ctx, PESSOAS, [NOTE])).toBe(false)
    })
  })
})

describe('a name inside an address is no unlinked mention (01a1fe44-a)', () => {
  const ADDRESSES = [
    'see https://porto.example/guide',
    'see http://porto.example/guide.',
    'see www.porto.example',
    'see [[https://example.com/a][Porto guide]]',
    'see [[https://porto.example/guide]]',
    'see [[file:/docs/Porto.pdf][Porto]]',
    'see [[file:assets/porto.png]]',
    'see [[id:aa000000-0000-4000-a000-000000000001][a Porto trip]]',
  ]
  const listed = (ctx: Ctx) => getUnlinkedMentions(ctx, PORTO, 50, 0).entries.map((e) => e.block.id)
  const say = (ctx: Ctx, text: string) => ctx.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(text, URL_ROW)

  for (const text of ADDRESSES) {
    it(`lists no row that reads "${text}", and the splice finds nothing to link`, () => {
      withCtx((ctx) => {
        say(ctx, text)
        expect(listed(ctx)).not.toContain(URL_ROW)
        expect(mentionsUnlinked(ctx, PORTO, [URL_ROW])).toBe(false)
        expect(() => linkUnlinkedMention(ctx, URL_ROW, PORTO)).toThrow(/no unlinked mention found in source block/)
      })
    })
  }

  it('lists a row with a bare id link and a plain mention, and links the plain one', () => {
    withCtx((ctx) => {
      const text = 'see [[id:aa000000-0000-4000-a000-000000000001]] and Porto'
      say(ctx, text)
      expect(listed(ctx)).toContain(URL_ROW)
      const { content } = linkUnlinkedMention(ctx, URL_ROW, PORTO)
      expect(content).toBe(`see [[id:aa000000-0000-4000-a000-000000000001]] and [[id:${PORTO}][Porto]]`)
    })
  })

  it('lists a row with an address and a plain mention, and links the plain one', () => {
    withCtx((ctx) => {
      const text = 'see https://porto.example/guide and [[https://x.org/Porto][a page]] and Porto'
      say(ctx, text)
      expect(listed(ctx)).toContain(URL_ROW)
      expect(mentionsUnlinked(ctx, PORTO, [URL_ROW])).toBe(true)
      const { content } = linkUnlinkedMention(ctx, URL_ROW, PORTO)
      expect(content).toBe(`see https://porto.example/guide and [[https://x.org/Porto][a page]] and [[id:${PORTO}][Porto]]`)
    })
  })
})

describe('a row with no link or address takes the index match (EA15b part 10, E88)', () => {
  // The whole read tests only the rows that may hold a link or an address;
  // the others pass as the full-text index matched them. Each name and
  // each text here, every row's verdict through the read equals the test
  // asked of the row alone, which tests every text.
  const NAMES = ['Porto', 'São Bento', 'Rua 25', '東京', 'Ação']
  const TEXTS = (name: string) => [
    `went to ${name} today`,
    `${name.toUpperCase()} again`,
    `went to ${name.normalize('NFD')} by train`,
    `a ${name}x word and ${name}s`,
    `see [[id:aa000000-0000-4000-a000-000000000001][${name}]] there`,
    `see [[id:aa000000-0000-4000-a000-000000000001]] and ${name}`,
    `see https://example.org/${name} and nothing else`,
    `see www.example.org and ${name}`,
    `HTTP://example.org then ${name}`,
    `[[https://example.org][${name} guide]]`,
    `${name.split(' ')[0]} and then ${name.split(' ').slice(1).join(' ')}`,
  ]

  for (const name of NAMES) {
    it(`lists the rows the test of each row lists, for "${name}"`, () => {
      withCtx((ctx) => {
        ctx.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(name, PORTO)
        const rows: string[] = []
        TEXTS(name).forEach((text, i) => {
          const id = `bb000000-0000-4000-a000-${String(i).padStart(12, '0')}`
          ctx.db
            .prepare("INSERT INTO blocks (id, content, created_at, updated_at) VALUES (?, ?, 0, ?)")
            .run(id, text, i)
          ctx.db
            .prepare("INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, '00000000-0000-0000-0000-000000000002', ?, 0)")
            .run(`pp${id.slice(2)}`, id, `z${String(i).padStart(3, '0')}`)
          rows.push(id)
        })
        const listed = new Set(getUnlinkedMentions(ctx, PORTO, 1_000, 0).entries.map((e) => e.block.id))
        const each = rows.filter((id) => mentionsUnlinked(ctx, PORTO, [id]))
        expect([...listed].filter((id) => rows.includes(id)).sort()).toEqual(each.sort())
        // The plain rows are among them.
        expect(listed.has(rows[0]!)).toBe(true)
        expect(listed.has(rows[1]!)).toBe(true)
      })
    })
  }
})
