// A drawer key changed outside Aleph, reloaded by heading (test audit W19): the reload leaves the index holding what a
// load of the new text builds, for every key the serializer writes. `reload.test.ts`'s walk changes a value's line,
// `:TYPE:` and `:MULTI:` alone, and the corpus it starts from holds no `:REQUIRED:`, `:LAST_REPEAT:`, `:SET_BY:`,
// `:SUGGEST:`, `:DEFAULT:`, `:INVERSE:` or `:PART_OF:`, so each of those is added here to a heading of the corpus.
//
// Each case loads the corpus, takes the files a save writes as the text the index holds, sets one drawer line of one
// heading as Emacs would, reloads one index by heading and loads a fresh one, and compares the two graphs. A case also
// holds that its edit changed what a load builds, so a key the load reads no more fails there too.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadFiles } from './load-files.js'
import { reloadByHeading } from './reload-plan.js'
import type { WorkspaceTexts } from './reload-types.js'
import { renderWorkspace } from './sync.js'
import { renderTrash } from './trash-render.js'
import { corpusText, graphDiff, graphOf } from './test-support.js'
import type { Ctx } from '../services/context.js'
import { createBlock } from '../services/block-edits.js'
import { syncTagTemplate } from '../services/tag-blocks.js'
import * as ticks from '../../../test-support/task-field-workspace.js'

const NOW = Date.UTC(2026, 9, 28, 12)
const corpus: WorkspaceTexts = {
  text: corpusText(),
  trash: readFileSync(join(import.meta.dirname, 'corpus', 'trash.org'), 'utf8'),
}

// The corpus's own headings.
const TASK_TAG = 'fa000000-0000-4000-a000-000000000001'
const EVENT_TAG = '06e4dfaf-686b-4476-b242-87106d1a1980'
const SNIPPET_TAG = '43004ae6-0508-4755-8608-afc155128fa8'
const TASK_FIELDS = 'fe000000-0000-4000-a000-000000000001'
const STATUS = 'fb000000-0000-4000-a000-000000000001'
const RATING = 'ccb5f4d8-57b0-46bf-aafa-0a8304ffd6cb'
const HORA = '8f3c3653-1558-4869-9cd5-85c05f07ccdc'
const HOME = '00000000-0000-0000-0000-000000000008'
const PROJECT = 'fd000000-0000-4000-a000-000000000001'
const ANA = 'fd000000-0000-4000-a000-000000000004'
const WRITE_THE_THING = 'fd000000-0000-4000-a000-000000000006'
const SEARCH_NODE = '2a66179b-00ba-4e09-a7d8-a968ef418988'
const TRAIL = 'd641b38f-5e2f-47dc-aafc-32c2c6a12c2f'
// Built text (docs/plans/built-text.md, D6): two tags with formulas, and a row of each of the load's cases.
const built = (n: string) => `01a1f700-0000-7a00-a000-0000000000${n}`
const STANDUP = built('a0')
const RETRO = built('a1')
const BUILT_ROW = built('a2')
const TYPED_ROW = built('a3')
const EMPTY_TYPED = built('a4')
const STOPPED_ROW = built('a5')
const EDITED_ROW = built('a6')
const TWO_TAGS = built('a7')
const UNTAGGED = built('a8')

/** The text with `key` of the heading holding `id` set to `value` (added when it has none), or taken out when `value` is null. */
function withDrawerLine(text: string, id: string, key: string, value: string | null): string {
  const lines = text.split('\n')
  const idAt = lines.indexOf(`:ID: ${id}`)
  if (idAt === -1) throw new Error(`no heading holds ${id}`)
  const end = lines.indexOf(':END:', idAt)
  const own = lines.findIndex((line, i) => i > idAt && i < end && line.startsWith(`${key}:`))
  const line = value === null ? [] : [`${key}: ${value}`]
  if (own !== -1) lines.splice(own, 1, ...line)
  else lines.splice(end, 0, ...line)
  return lines.join('\n')
}

const saved = (db: Database): WorkspaceTexts => {
  const { text, written } = renderWorkspace(db)
  return { text, trash: renderTrash(db, written).text }
}

const loaded = (texts: WorkspaceTexts, dir: string): Database => {
  const db = openDatabase(dir)
  loadFiles(db, texts.text, { zone: hostTimeZone(), trash: texts.trash, now: NOW })
  return db
}

/**
 * What the reload leaves apart from a load of the edited text ('' when they agree), and what the edit changed in a load
 * ('' when it changed nothing).
 */
function reloadedAfter(change: (text: string) => string, probe?: (kept: Database) => void): { apart: string; changed: string } {
  return reloadedAfterTexts((texts) => ({ text: change(texts.text), trash: texts.trash }), probe)
}

/** `reloadedAfter`, with an edit that may change the trash file too. */
function reloadedAfterTexts(change: (texts: WorkspaceTexts) => WorkspaceTexts, probe?: (kept: Database) => void): { apart: string; changed: string } {
  const root = mkdtempSync(join(tmpdir(), 'aleph-drawer-keys-'))
  try {
    const first = loaded(corpus, join(root, 'first'))
    const before = saved(first)
    first.close()
    const kept = loaded(before, join(root, 'kept'))
    const unedited = loaded(before, join(root, 'unedited'))
    const after = change(before)
    const fresh = loaded(after, join(root, 'fresh'))
    try {
      const done = reloadByHeading(kept, before, after, {
        syncTagTemplate: (db: Database, tag: string, at: number) => {
          syncTagTemplate({ db, requestOrgSync: () => {} }, tag, at)
        },
        now: NOW,
      })
      if (!done.ok) return { apart: `refused: ${done.reason}`, changed: '' }
      probe?.(kept)
      return { apart: graphDiff(graphOf(kept), graphOf(fresh)), changed: graphDiff(graphOf(unedited), graphOf(fresh)) }
    } finally {
      fresh.close()
      unedited.close()
      kept.close()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

const CASES: ReadonlyArray<readonly [string, string, string, string | null]> = [
  ['a tag’s colour', TASK_TAG, ':COLOR', '#336699'],
  ['a tag’s colour taken out', TASK_TAG, ':COLOR', null],
  ['a tag’s child tag', TASK_TAG, ':CHILDREN', 'event'],
  ['a tag’s task setting off', TASK_TAG, ':TASK', 'off'],
  ['a tag that extends another', EVENT_TAG, ':EXTENDS', 'snippet'],
  ['a tag’s clippings switched off', SNIPPET_TAG, ':CLIPPINGS', null],
  ['the fields a tag requires (:REQUIRED:)', TASK_FIELDS, ':REQUIRED', 'status'],
  ['a field that offers no saved suggestions (:SUGGEST:)', STATUS, ':SUGGEST', 'false'],
  ['a field’s default (:DEFAULT:)', RATING, ':DEFAULT', '3'],
  ['a field that shows a system variable (:SET_BY:)', HORA, ':SET_BY', 'today'],
  ['a field’s inverse name (:INVERSE:)', RATING, ':INVERSE', 'Rated by'],
  ['a field whose holder is part of its value (:PART_OF:)', RATING, ':PART_OF', 't'],
  ['a task last done (:LAST_REPEAT:)', WRITE_THE_THING, ':LAST_REPEAT', '[2026-11-01 Sun 10:00]'],
  ['a list’s sort', PROJECT, ':SORT', 'field rating asc'],
  ['a list’s group', PROJECT, ':GROUP', null],
  ['a list’s filter', PROJECT, ':FILTER', null],
  ['the fields a list shows', HOME, ':SHOW', 'path'],
  ['a search node’s query', SEARCH_NODE, ':QUERY', '{"filter":{"kind":"text","text":"lima","exact":true}}'],
  ['a row’s other names', ANA, ':ALIASES', '"Ana L."'],
  ['the fields a row hides', WRITE_THE_THING, ':HIDDEN', 'status'],
  ['a trail’s start', TRAIL, ':FROM', '[[id:fd000000-0000-4000-a000-000000000004][Ana]]'],
  ['a built row’s typed text (:TEXT:)', BUILT_ROW, ':TEXT', 'Standup, again'],
  ['a built row’s heading hash (:BUILT:), as an edit outside Aleph leaves it', BUILT_ROW, ':BUILT', '00000000'],
  ['a built row stopped (:TEXT_BY: typed)', TYPED_ROW, ':TEXT_BY', 'typed'],
  ['the tag that builds a row with two (:TEXT_BY: #tag)', TWO_TAGS, ':TEXT_BY', '#retro'],
  ['a tag’s text formula taken out', STANDUP, ':TEXT_BY', null],
  ['a second tag’s text formula taken out', RETRO, ':TEXT_BY', null],
  ['a tag’s text formula put on', TASK_TAG, ':TEXT_BY', 'formula'],
]

describe('a drawer key changed outside Aleph, reloaded by heading, builds what a full load builds (W19)', () => {
  for (const [name, id, key, value] of CASES) {
    it(name, () => {
      const { apart, changed } = reloadedAfter((text) => withDrawerLine(text, id, key, value))
      expect(apart).toBe('')
      expect(changed, 'the edit changes what a load builds').not.toBe('')
    })
  }
})

/** The built row's line, typed text and whether building stopped. */
const builtLine = (db: Database): unknown => db.prepare('SELECT typed, stopped FROM built_rows WHERE block_id = ?').get(BUILT_ROW)

describe('a built row read by D6’s rule (docs/plans/built-text.md)', () => {
  it('reads each case of the rule into its line, and a save writes back what a load reads again', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-built-rows-'))
    try {
      const db = loaded(corpus, join(root, 'first'))
      const lines = db.prepare('SELECT block_id, tag_id, typed, stopped FROM built_rows ORDER BY block_id').all()
      const content = (id: string) => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id)
      expect(lines).toEqual([
        { block_id: BUILT_ROW, tag_id: STANDUP, typed: 'Standup', stopped: 0 },
        { block_id: TYPED_ROW, tag_id: STANDUP, typed: 'Daily sync', stopped: 0 },
        { block_id: EMPTY_TYPED, tag_id: STANDUP, typed: '', stopped: 0 },
        { block_id: STOPPED_ROW, tag_id: STANDUP, typed: 'Standup', stopped: 1 },
        { block_id: EDITED_ROW, tag_id: STANDUP, typed: 'Standup', stopped: 1 },
        { block_id: TWO_TAGS, tag_id: STANDUP, typed: 'Retro', stopped: 0 },
      ])
      // The headings stay the rows' text; a row no tag builds reads as its typed text.
      expect(content(BUILT_ROW)).toBe('Standup — 21 Oct')
      expect(content(EDITED_ROW)).toBe('Standup edited in Emacs')
      expect(content(UNTAGGED)).toBe('Typed again')
      expect(db.prepare('SELECT tag_id FROM tag_text_formulas ORDER BY 1').pluck().all()).toEqual([STANDUP, RETRO])
      // From a save on (the corpus's first load trashes a template copy of its own), a load of a save is a load again.
      const once = saved(db)
      // A heading edited outside Aleph stops building at the save; a row no tag builds writes its typed text as its heading.
      expect(once.text).toContain(
        `* Standup edited in Emacs  :standup:\n:PROPERTIES:\n:ID: ${EDITED_ROW}\n:CREATED: [2026-12-21 Mon 10:00]\n:TEXT_BY: typed\n:TEXT: Standup\n:END:\n`,
      )
      expect(once.text).toContain(`* Typed again\n:PROPERTIES:\n:ID: ${UNTAGGED}\n:CREATED: [2026-12-21 Mon 10:00]\n:END:\n`)
      const second = loaded(once, join(root, 'second'))
      expect(saved(second)).toEqual(once)
      const third = loaded(saved(second), join(root, 'third'))
      expect(graphDiff(graphOf(third), graphOf(second))).toBe('')
      third.close()
      second.close()
      db.close()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('stops building a row whose heading was edited outside Aleph, as a load does', () => {
    const { apart, changed } = reloadedAfter((text) => text.replace('* Standup — 21 Oct  :standup:', '* Standup — 22 Oct  :standup:'))
    expect(apart).toBe('')
    expect(changed, 'the edit changes what a load builds').not.toBe('')
  })

  it('keeps building a row whose tags Emacs realigned to its column, as a load does', () => {
    // Emacs realigns a heading's tags whenever it touches the heading (`org-tags-column`).
    const { apart } = reloadedAfter(
      (text) => text.replace('* Standup — 21 Oct  :standup:', `* Standup — 21 Oct${' '.repeat(48)}:standup:`),
      (kept) => {
        expect(builtLine(kept)).toEqual({ typed: 'Standup', stopped: 0 })
      },
    )
    expect(apart).toBe('')
  })

  it('reads a :TEXT: that Emacs set, padded to its column, as the typed text alone, as a load does', () => {
    // `org-set-property` writes `:TEXT:     Weekly standup` (`org-property-format`).
    const { apart, changed } = reloadedAfter(
      (text) => withDrawerLine(text, BUILT_ROW, ':TEXT', '    Weekly standup'),
      (kept) => {
        expect(builtLine(kept)).toEqual({ typed: 'Weekly standup', stopped: 0 })
      },
    )
    expect(apart).toBe('')
    expect(changed, 'the edit changes what a load builds').not.toBe('')
  })

  it('reads a row tagged outside Aleph with a tag that builds as built from its heading', () => {
    const { apart, changed } = reloadedAfter((text) => text.replace('* Typed again\n', '* Typed again  :standup:\n'))
    expect(apart).toBe('')
    expect(changed, 'the edit changes what a load builds').not.toBe('')
  })
})

// A block that is one link and nothing else, typed under a plain row with a drawer of its own: the load turns it into a
// place of the node it names (`convertSoleLinkWrappers`), and a reload does the same (test audit ME6).
const WRAPPED_IN = '01a1f600-0000-7a00-a000-000000000041'
const WRAPPER = '01a1f600-0000-7a00-a000-000000000043'

describe('a block that is one link, typed outside Aleph, reloaded by heading (ME6)', () => {
  // A bug, macedotavares/aleph-backlog#1332: the reload keeps the block and writes a link line naming it, where a load
  // makes it a place of the node it names. It passes the day the reload does what the load does.
  it('becomes a place of its node, as in a load', () => {
    const typed = (text: string) => {
      const lines = text.split('\n')
      const end = lines.indexOf(':END:', lines.indexOf(`:ID: ${WRAPPED_IN}`))
      lines.splice(
        end + 1,
        0,
        '**** [[id:fd000000-0000-4000-a000-000000000003][A detail]]',
        ':PROPERTIES:',
        `:ID: ${WRAPPER}`,
        ':CREATED: [2026-10-29 Thu 09:00]',
        ':END:',
      )
      return lines.join('\n')
    }
    let held = ''
    const { apart, changed } = reloadedAfter(typed, (kept) => {
      held = JSON.stringify(kept.prepare('SELECT id FROM blocks WHERE id = ?').all(WRAPPER))
    })
    expect(apart).toBe('')
    expect(changed, 'the edit changes what a load builds').not.toBe('')
    // The block went: its place is a place of the node it names.
    expect(held).toBe('[]')
  })
})

// A field's definition moved into or out of the trash outside Aleph (backlog #1366): a holder's property heading links
// it either way, and the field stays its definition's while the trash file holds it.
const VENUE = 'fb000000-0000-4000-a000-0000000000a1'

/** `texts` with the definition heading holding `id` moved from the org file into the trash file, as a trash on another computer writes it. */
function intoTrash(texts: WorkspaceTexts, id: string): WorkspaceTexts {
  const lines = texts.text.split('\n')
  const at = lines.indexOf(`:ID: ${id}`)
  let start = at
  while (!/^\*+ /u.test(lines[start] ?? '* ')) start--
  let end = lines.indexOf(':END:', at) + 1
  while (end < lines.length && !/^\*+ /u.test(lines[end] ?? '')) end++
  const heading = lines.slice(start, end)
  heading.splice(heading.indexOf(':END:'), 0, ':TRASHED: [2026-10-29 Thu 09:00]', ':TRASHED_FROM: [[id:00000000-0000-0000-0000-000000000005][Properties]]')
  heading[0] = (heading[0] ?? '').replace(/^\*+/u, '*')
  lines.splice(start, end - start)
  return { text: lines.join('\n'), trash: `${texts.trash.replace(/\n*$/u, '\n')}${heading.join('\n')}\n` }
}

describe('a field’s definition moved into or out of the trash outside Aleph, reloaded by heading, builds what a full load builds (backlog #1366)', () => {
  it('a definition put in the trash file, as a trash on another computer leaves it', () => {
    const { apart, changed } = reloadedAfterTexts((texts) => intoTrash(texts, RATING))
    expect(apart).toBe('')
    expect(changed, 'the edit changes what a load builds').not.toBe('')
  })
  it('a definition taken out of the trash file by hand, its holder still linking it', () => {
    const { apart, changed } = reloadedAfterTexts((texts) => ({
      text: texts.text,
      trash: texts.trash
        .split(/(?=^\* )/mu)
        .filter((entry) => !entry.includes(`:ID: ${VENUE}\n`))
        .join(''),
    }))
    expect(apart).toBe('')
    expect(changed, 'the edit changes what a load builds').not.toBe('')
  })
})

// A task's keyword changed outside Aleph, its field holding a value of yours, which stays, or only what the box writes,
// which follows the keyword (backlog #1858 and #2089).
describe('a task’s keyword changed outside Aleph, reloaded by heading, leaves its field as a full load does (#1858)', () => {
  const reloadedDone = (task: string, field: string, hold: (ctx: Ctx) => unknown) => {
    const before = ticks.withTicks((ctx) => {
      hold(ctx)
      return saved(ctx.db)
    })
    const after = ticks.withKeyword(before, task, 'TODO', 'DONE')
    const held = (ctx: Ctx) => ({ nodes: ticks.heldNodes(ctx, task, field), texts: ticks.heldTexts(ctx, task, field) })
    const read = (ctx: Ctx) => ({ graph: graphOf(ctx.db), held: held(ctx), trash: ticks.trashed(ctx.db) })
    const was = ticks.withTicks(held, before)
    const kept = ticks.withTicks((ctx) => {
      expect(reloadByHeading(ctx.db, before, after, { now: NOW }).ok).toBe(true)
      return read(ctx)
    }, before)
    return { was, kept, fresh: ticks.withTicks(read, after) }
  }

  for (const { name, task, field, hold } of ticks.HELD) {
    it(name, () => {
      const { was, kept, fresh } = reloadedDone(task, field, hold)
      expect(graphDiff(kept.graph, fresh.graph)).toBe('')
      expect(kept.held).toEqual(was)
      expect(kept.trash).toEqual({ rows: [], listed: [] })
    })
  }

  for (const [name, task, field, hold] of [
    [
      'an option',
      ticks.INVOICES,
      ticks.STATUS,
      (ctx) => {
        ticks.nameValue(ctx, ticks.INVOICES, ticks.STATUS, ticks.DOING)
      },
    ],
    [
      'an option’s name typed as plain text',
      ticks.INVOICES,
      ticks.STATUS,
      (ctx) => {
        ticks.typeValue(ctx, ticks.INVOICES, ticks.STATUS, 'Doing')
      },
    ],
    [
      'an option’s name typed as plain text that another row links to',
      ticks.INVOICES,
      ticks.STATUS,
      (ctx) => {
        const node = ticks.typeValue(ctx, ticks.INVOICES, ticks.STATUS, 'Doing')
        createBlock(ctx, `See [[id:${node}][Doing]]`, null, ticks.NOTES, 'a0')
      },
    ],
    [
      'false, twice',
      ticks.PLANTS,
      ticks.FINISHED,
      (ctx) => {
        ticks.typeValue(ctx, ticks.PLANTS, ticks.FINISHED, 'false')
        ticks.typeValue(ctx, ticks.PLANTS, ticks.FINISHED, 'false')
      },
    ],
    ['nothing', ticks.PLANTS, ticks.FINISHED, () => {}],
  ] as ReadonlyArray<readonly [string, string, string, (ctx: Ctx) => void]>) {
    it(`${name}: the field follows the keyword`, () => {
      const { was, kept, fresh } = reloadedDone(task, field, hold)
      expect(graphDiff(kept.graph, fresh.graph)).toBe('')
      expect(kept.held).not.toEqual(was)
      expect(kept.trash).toEqual({ rows: [], listed: [] })
    })
  }
})
