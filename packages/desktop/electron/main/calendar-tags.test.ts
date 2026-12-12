// The tag a Calendar level gives its nodes (backlog #59,
// docs/plans/calendar-tags.md): Settings › Calendar names a tag for every
// year, month and day, and each node of the level carries it by the setting
// alone. The index holds it as a row marked implied, which no file writes,
// so the index stays what a load of the files builds, past days included. A
// day shows the tag's fields; a value filled on one writes the day, with no
// tag on its heading; the tag taken off the level leaves the value.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dayBlockId, monthBlockId, present, yearBlockId, type CalendarTagsSettings } from '@aleph/shared'
import { graphDiff, graphOf, writeFolderText } from './org-sync/test-support.js'
import { createBlock } from './services/block-edits.js'
import { addPropertyValue, getBlockProperties } from './services/block-properties.js'
import { getOrCreateDate } from './services/calendar-dates.js'
import { getBlockTags } from './services/tag-blocks.js'
import { addTag, deleteTag, removeTag, renameTag } from './services/tag-edits.js'
import { tagCarrierCounts } from './services/kept-counts.js'
import { readTaggedWindow } from './services/tagged-window.js'
import { restoreBlock, trashBlock } from './services/trash.js'
import type { Ctx } from './services/context.js'
import { partialIndexes, planOf, wholeScans } from './db/whole-scans.js'
import { createWorkspaceSession } from './workspace-session.js'
import { writeWorkspaceSettings } from './workspace-settings.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const STAMP = '[2026-09-20 Sun 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') => `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const HOME = '00000000-0000-0000-0000-000000000008'
const ENTRY_TAG = 'fa000000-0000-4000-a000-000000000001'
const SEASON_TAG = 'fa000000-0000-4000-a000-000000000002'
const WEATHER = 'fb000000-0000-4000-a000-000000000001'
const TEMPLATE_ROW = 'fe000000-0000-4000-a000-000000000004'

// #entry binds Weather and holds one Template row; #season binds nothing.
const ORG =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', HOME) +
  h(3, 'A note', 'ab000000-0000-4000-a000-000000000001') +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'entry', ENTRY_TAG) +
  h(4, 'Fields', 'fe000000-0000-4000-a000-000000000001', ':KIND: fields\n') +
  `***** [[ref:${WEATHER}][Weather]]\n` +
  h(4, 'Template', 'fe000000-0000-4000-a000-000000000003', ':KIND: template\n') +
  h(5, 'What happened', TEMPLATE_ROW) +
  h(3, 'season', SEASON_TAG) +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'Weather', WEATHER, ':TYPE: free\n:MULTI: false\n')

let root: string
let folder: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-calendar-tags-'))
  folder = join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

const status = () => ({ path: join(folder, 'home.org'), dir: folder, status: 'ready' as const })

/** A session on the folder, `act` run in it, then closed: its save lands as the session's own does. */
function inSession<T>(act: (ctx: Ctx) => T, opts?: { rebuild: true }): T {
  const s = createWorkspaceSession(join(root, 'app'), 'build-1')
  s.open(status(), opts)
  try {
    return act(present(s.getCtx()))
  } finally {
    s.close()
  }
}

const NONE: CalendarTagsSettings = { year: null, month: null, day: null }
/** Settings › Calendar's pickers, as a window writes them. */
const choose = (tags: Partial<CalendarTagsSettings>) => writeWorkspaceSettings(folder, { calendarTags: { ...NONE, ...tags } })

const day = (d: number) => dayBlockId(2026, 9, d)
/** Every tag row of a node: its name, and whether its level gives it. */
const tagRows = (ctx: Ctx, id: string) =>
  (ctx.db.prepare('SELECT tag, implied FROM block_tags WHERE block_id = ? ORDER BY tag').all(id) as Array<{ tag: string; implied: number }>).map(
    (r) => `${r.tag}${r.implied === 1 ? ' (implied)' : ''}`,
  )
const fieldNames = (ctx: Ctx, id: string) => getBlockProperties(ctx, id).map((p) => p.key)
/** The text of each value of a node's first field: a value's text is its own block's. */
const firstFieldValues = (ctx: Ctx, id: string) =>
  present(getBlockProperties(ctx, id)[0]).values.map((v) => ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(v.refBlockId))

/** Every file of the folder's calendar, together. */
function calendarText(): string {
  const dir = join(folder, 'calendar')
  if (!existsSync(dir)) return ''
  return readdirSync(dir)
    .map((f) => readFileSync(join(dir, f), 'utf8'))
    .join('\n')
}

/** The index a session keeps, held to the one a load of the files builds. */
function expectIndexIsALoad(): void {
  const kept = inSession((ctx) => graphOf(ctx.db))
  const built = inSession((ctx) => graphOf(ctx.db), { rebuild: true })
  const diff = graphDiff(kept, built)
  if (diff !== '') console.log('DIFF', diff)
  expect(diff).toBe('')
}

/** Two written days in September 2026, the 25th and the 26th. */
function twoDays(): void {
  inSession((ctx) => {
    for (const d of [25, 26]) createBlock(ctx, `Something on the ${d}th`, null, getOrCreateDate(ctx, 2026, 9, d).dayId, 'a0')
  })
}

describe('a Calendar level’s tag (#59)', () => {
  it('reaches every day there is, past ones included, and the index is what a load builds', () => {
    twoDays()
    inSession((ctx) => {
      choose({ day: ENTRY_TAG })
      expect(tagRows(ctx, day(25))).toEqual(['entry (implied)'])
      expect(tagRows(ctx, day(26))).toEqual(['entry (implied)'])
      // The month and the year have no tag of their own level.
      expect(tagRows(ctx, monthBlockId(2026, 9))).toEqual([])
      expect(tagRows(ctx, yearBlockId(2026))).toEqual([])
      // A day made later carries it from its making.
      const { dayId } = getOrCreateDate(ctx, 2026, 9, 27)
      expect(tagRows(ctx, dayId)).toEqual(['entry (implied)'])
    })
    expectIndexIsALoad()
    // A kept open and a rebuild both hold the rows.
    inSession((ctx) => {
      expect(tagRows(ctx, day(25))).toEqual(['entry (implied)'])
    })
    inSession(
      (ctx) => {
        expect(tagRows(ctx, day(25))).toEqual(['entry (implied)'])
      },
      { rebuild: true },
    )
  })

  it('gives each level its own tag', () => {
    twoDays()
    inSession((ctx) => {
      choose({ year: SEASON_TAG, month: SEASON_TAG, day: ENTRY_TAG })
      expect(tagRows(ctx, yearBlockId(2026))).toEqual(['season (implied)'])
      expect(tagRows(ctx, monthBlockId(2026, 9))).toEqual(['season (implied)'])
      expect(tagRows(ctx, day(25))).toEqual(['entry (implied)'])
      // Another tag chosen for the days: the level's rows are swapped.
      choose({ year: SEASON_TAG, month: null, day: SEASON_TAG })
      expect(tagRows(ctx, monthBlockId(2026, 9))).toEqual([])
      expect(tagRows(ctx, day(25))).toEqual(['season (implied)'])
    })
    expectIndexIsALoad()
  })

  it('writes nothing in the files: no tag on a written day, and an empty day stays out', () => {
    twoDays()
    const before = calendarText()
    inSession((ctx) => {
      choose({ day: ENTRY_TAG })
      // Today's page, visited and empty.
      getOrCreateDate(ctx, 2026, 9, 28)
    })
    expect(calendarText()).toBe(before)
    expect(calendarText()).not.toContain(':entry:')
    expect(calendarText()).not.toContain('2026-09-28')
    // The empty day leaves the index at the next open, its implied tag with it.
    inSession((ctx) => {
      expect(ctx.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(day(28))).toBeUndefined()
      expect(ctx.db.prepare('SELECT 1 FROM block_tags WHERE block_id = ?').get(day(28))).toBeUndefined()
    })
  })

  it('draws no chip, files no day in the Library and copies no Template row onto a day', () => {
    twoDays()
    inSession((ctx) => {
      choose({ day: ENTRY_TAG })
      // The chips read a node's own tags.
      expect(getBlockTags(ctx, day(25))).toEqual([])
      expect(ctx.db.prepare("SELECT 1 FROM placements WHERE block_id = ? AND parent_id = '00000000-0000-0000-0000-000000000003'").get(day(25))).toBeUndefined()
      // The Template's row is copied onto a node that carries the tag as its own, and never onto a day.
      expect(ctx.db.prepare('SELECT COUNT(*) FROM blocks WHERE template_source_id = ?').pluck().get(TEMPLATE_ROW)).toBe(0)
    })
  })

  it('counts its days on the Tags page and lists them on the tag’s page', () => {
    twoDays()
    inSession((ctx) => {
      addTag(ctx, 'ab000000-0000-4000-a000-000000000001', 'entry')
      choose({ day: ENTRY_TAG })
      expect(tagCarrierCounts(ctx.db, ['entry']).get('entry')).toBe(3)
      const listed = readTaggedWindow(ctx, 'entry', 0, 10)
      expect(listed.length).toBe(3)
      expect(listed.rows.map((r) => r.block.id).sort()).toEqual(['ab000000-0000-4000-a000-000000000001', day(25), day(26)].sort())
      choose({})
      expect(tagCarrierCounts(ctx.db, ['entry']).get('entry')).toBe(1)
    })
  })

  it('keeps its level through a rename (rule 12)', () => {
    twoDays()
    inSession((ctx) => {
      choose({ day: ENTRY_TAG })
      ctx.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('journal', ENTRY_TAG)
      renameTag(ctx, 'entry', 'journal')
      expect(tagRows(ctx, day(25))).toEqual(['journal (implied)'])
      expect(fieldNames(ctx, day(25))).toEqual(['Weather'])
      // A day made after the rename carries the new name.
      expect(tagRows(ctx, getOrCreateDate(ctx, 2026, 9, 27).dayId)).toEqual(['journal (implied)'])
    })
    expectIndexIsALoad()
    inSession(
      (ctx) => {
        expect(tagRows(ctx, day(26))).toEqual(['journal (implied)'])
      },
      { rebuild: true },
    )
  })

  it('gives nothing while its tag is in the Trash, and gives again once it is restored', () => {
    twoDays()
    inSession((ctx) => {
      choose({ day: ENTRY_TAG })
      const deleted = deleteTag(ctx, 'entry')
      // The delete's receipt names the rows that carried it as their own: no day among them.
      expect(deleted.carriers).toEqual([])
      expect(tagRows(ctx, day(25))).toEqual([])
      expect(fieldNames(ctx, day(25))).toEqual([])
      restoreBlock(ctx, ENTRY_TAG)
      expect(tagRows(ctx, day(25))).toEqual(['entry (implied)'])
      // A tag sent to the Trash from its row in Tags leaves the level empty too.
      trashBlock(ctx, ENTRY_TAG)
      expect(tagRows(ctx, day(25))).toEqual([])
      restoreBlock(ctx, ENTRY_TAG)
      expect(tagRows(ctx, day(26))).toEqual(['entry (implied)'])
    })
    expectIndexIsALoad()
  })

  it('leaves a tag of the day’s own as it is, and stands again when that tag is taken off', () => {
    twoDays()
    inSession((ctx) => {
      choose({ day: ENTRY_TAG })
      // The same tag added on the day's own row: its own from now on, written in its file.
      addTag(ctx, day(25), 'entry')
      expect(tagRows(ctx, day(25))).toEqual(['entry'])
      expect(getBlockTags(ctx, day(25)).map((t) => t.tag)).toEqual(['entry'])
    })
    expect(calendarText()).toMatch(/2026-09-25 Friday\s+:entry:/)
    expectIndexIsALoad()
    inSession((ctx) => {
      removeTag(ctx, day(25), 'entry')
      expect(tagRows(ctx, day(25))).toEqual(['entry (implied)'])
      // A tag its level gives can't be taken off a day: Settings › Calendar clears it.
      removeTag(ctx, day(26), 'entry')
      expect(tagRows(ctx, day(26))).toEqual(['entry (implied)'])
    })
    expect(calendarText()).not.toContain(':entry:')
    expectIndexIsALoad()
  })
})

describe('a day’s fields, from its level’s tag (#59, part 2)', () => {
  it('shows the tag’s fields on every day, empty, and writes none', () => {
    twoDays()
    const before = calendarText()
    inSession((ctx) => {
      choose({ day: ENTRY_TAG })
      expect(fieldNames(ctx, day(25))).toEqual(['Weather'])
      expect(getBlockProperties(ctx, day(25))[0]?.values).toEqual([])
      // An empty day shows them too.
      expect(fieldNames(ctx, getOrCreateDate(ctx, 2026, 9, 28).dayId)).toEqual(['Weather'])
    })
    expect(calendarText()).toBe(before)
  })

  it('writes a filled field in the day’s Properties outline, its heading with no tag', () => {
    inSession((ctx) => {
      choose({ day: ENTRY_TAG })
      // A day with no row: the value alone writes it.
      const { dayId } = getOrCreateDate(ctx, 2026, 9, 28)
      const field = present(getBlockProperties(ctx, dayId)[0])
      addPropertyValue(ctx, { id: field.id, blockId: dayId, propertyId: WEATHER }, 'Clear', null)
    })
    const text = calendarText()
    expect(text).toContain('2026-09-28 Monday')
    expect(text).not.toContain(':entry:')
    expect(text).toContain(`[[id:${WEATHER}][Weather]]`)
    expect(text).toContain('Clear')
    expectIndexIsALoad()
    inSession(
      (ctx) => {
        const field = present(getBlockProperties(ctx, day(28))[0])
        expect(field.key).toBe('Weather')
        expect(firstFieldValues(ctx, day(28))).toEqual(['Clear'])
      },
      { rebuild: true },
    )
  })

  it('leaves the value behind when the tag is taken off the level', () => {
    inSession((ctx) => {
      choose({ day: ENTRY_TAG })
      const { dayId } = getOrCreateDate(ctx, 2026, 9, 28)
      const field = present(getBlockProperties(ctx, dayId)[0])
      addPropertyValue(ctx, { id: field.id, blockId: dayId, propertyId: WEATHER }, 'Clear', null)
      getOrCreateDate(ctx, 2026, 9, 29)
    })
    const written = calendarText()
    inSession((ctx) => {
      choose({})
      expect(tagRows(ctx, day(28))).toEqual([])
      // The filled field stays, a field of the day's own; the empty one goes.
      const fields = getBlockProperties(ctx, day(28))
      expect(fields.map((p) => p.key)).toEqual(['Weather'])
      expect(firstFieldValues(ctx, day(28))).toEqual(['Clear'])
    })
    // The file holds the day as it did.
    expect(calendarText()).toBe(written)
    expectIndexIsALoad()
    // Chosen again, the tag finds its value where it was left.
    inSession((ctx) => {
      choose({ day: ENTRY_TAG })
      expect(tagRows(ctx, day(28))).toEqual(['entry (implied)'])
      expect(firstFieldValues(ctx, day(28))).toEqual(['Clear'])
    })
  })
})

describe('what a change of the setting reads (#59)', () => {
  it('reads the levels’ rows by their own index, and no large table whole', () => {
    twoDays()
    inSession((ctx) => {
      const db = ctx.db
      const seen = new Set<string>()
      const prepare = db.prepare.bind(db)
      vi.spyOn(db, 'prepare').mockImplementation((sql: string) => {
        seen.add(sql)
        return prepare(sql)
      })
      choose({ year: SEASON_TAG, month: SEASON_TAG, day: ENTRY_TAG })
      choose({ day: SEASON_TAG })
      vi.restoreAllMocks()
      const settles = [...seen].filter((sql) => sql.includes('implied'))
      // The stale rows' delete and a statement a level.
      expect(settles.length).toBeGreaterThanOrEqual(4)
      const partial = partialIndexes(db)
      for (const sql of settles) {
        const named = Object.fromEntries([...sql.matchAll(/@(\w+)/g)].map((m) => [present(m[1]), 'x']))
        const plan = planOf(db, sql, Object.keys(named).length > 0 ? [named] : [...sql.matchAll(/\?/g)].map(() => 'x'))
        expect(plan.length, sql).toBeGreaterThan(0)
        expect(wholeScans(sql, plan, partial), sql).toEqual([])
        // `block_tags` is read by a seek, or by the index of the implied rows alone.
        expect(
          plan.filter((step) => step.startsWith('SCAN block_tags') && !step.includes('idx_block_tags_implied')),
          sql,
        ).toEqual([])
      }
    })
  })
})

describe('the setting between sessions (#59)', () => {
  it('takes a tag chosen in the settings file while Aleph was closed', () => {
    twoDays()
    // With no session open the write goes to the folder's file alone.
    choose({ day: ENTRY_TAG })
    inSession((ctx) => {
      expect(tagRows(ctx, day(25))).toEqual(['entry (implied)'])
    })
    choose({})
    inSession((ctx) => {
      expect(tagRows(ctx, day(25))).toEqual([])
    })
  })

  it('carries no tag for a setting that names a block that is no tag', () => {
    twoDays()
    inSession((ctx) => {
      choose({ day: HOME, month: 'no-such-block' })
      expect(tagRows(ctx, day(25))).toEqual([])
      expect(tagRows(ctx, monthBlockId(2026, 9))).toEqual([])
    })
  })
})
