// P2's guarantee (docs/plans/p2-saves-write-what-changed.md): a save that
// reads only what changed writes the text a full render writes. Each case
// drives the services, then renders through the writer and in full, and
// holds the two equal; a seeded random walk then mixes the same operations.

import { linkRows } from '../../../test-support/link-rows.js'
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { DAYS_BLOCK_ID, FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import {
  addPropertyValue,
  addTag,
  addTagProperty,
  createBlock,
  createPropertyDefinition,
  deleteTag,
  getBlock,
  getBlockProperties,
  getOrCreateDate,
  hideBlockField,
  removePropertyValue,
  removeTag,
  removeTagProperty,
  renameTag,
  setBlockNote,
  setTaskState,
  showBlockField,
  updateBlock,
  updatePropertyDefinition,
  updateTagPropertyRequired,
} from '../services/blocks.js'
import type { Ctx } from '../services/context.js'
import { setCodeHeader } from '../services/code-blocks.js'
import { clipPassage } from '../services/clippings.js'
import { deleteRendering } from '../services/delete-rendering.js'
import { createPlacement, movePlacement, pinBlock, unpinBlock } from '../services/placements.js'
import { duplicateRows, pasteRows, undoPasteRows } from '../services/paste-rows.js'
import { copyRows } from '../services/rows-clipboard.js'
import type { PasteReceipt, RelabelReceipt } from '@aleph/shared'
import { setBlockKind, setSearchQuery } from '../services/search.js'
import { setTagColor } from '../services/tag-colors.js'
import { setClippingsTag } from '../services/tag-clippings.js'
import { setTagChildTag } from '../services/tag-children.js'
import { replaceTag } from '../services/tag-replace.js'
import { restoreLabels, settleLabels } from '../services/labels.js'
import { makeMainName, setOtherNames } from '../services/other-names.js'
import { setTagExtends } from '../services/tag-extends.js'
import { restoreBlock, trashBlock } from '../services/trash.js'
import { setBlockView } from '../services/views.js'
import { keepTrail, replaceTrailPath } from '../services/trail-keep.js'
import { loadWorkspace } from './load.js'
import { OrgWriter } from './org-writer.js'
import { serializeWorkspace } from './sync.js'

const STAMP = '[2026-09-30 Wed 12:00]'
const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const TAGS = '00000000-0000-0000-0000-000000000004'
const PROPS = '00000000-0000-0000-0000-000000000005'
const TASK = 'fa000000-0000-4000-a000-000000000001'
const NOTE_TAG = 'fa000000-0000-4000-a000-000000000002'
const STATUS = 'fb000000-0000-4000-a000-000000000001'
const DIRECTOR = 'fb000000-0000-4000-a000-000000000002'
const TODO = 'fc000000-0000-4000-a000-000000000001'
const DONE = 'fc000000-0000-4000-a000-000000000003'
const PROJECT = 'fd000000-0000-4000-a000-000000000001'
const STEP = 'fd000000-0000-4000-a000-000000000002'
const DETAIL = 'fd000000-0000-4000-a000-000000000003'
const PERSON = 'fd000000-0000-4000-a000-000000000004'
const MENTION = 'fd000000-0000-4000-a000-000000000005'
const WRITE = 'fd000000-0000-4000-a000-000000000006'
const FILM = 'fd000000-0000-4000-a000-000000000007'
const SHARED = 'fd000000-0000-4000-a000-000000000008'
const SEARCH = 'fd000000-0000-4000-a000-000000000009'
const YEAR = 'fe100000-0000-4000-a000-000000000001'
const MONTH = 'fe100000-0000-4000-a000-000000000002'
const DAY = 'fe100000-0000-4000-a000-000000000003'
const DAY_ROW = 'fe100000-0000-4000-a000-000000000004'
const FIELDS = 'fe000000-0000-4000-a000-000000000001'
const OPTIONS = 'fe000000-0000-4000-a000-000000000002'

const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`

// A project with a step and a detail under it, the detail also placed under
// Home with no Library entry (a clone whose home is the earliest place); a
// person mentioned from another row; a node filed in the Library and placed
// under Home; a film whose director is a value written as its own line
// (`ownLine`); a #task with a status field, a #note extending it; a search
// node naming a relation target; a day with a row in it; a pin.
const SOURCE =
  h(1, 'Root', ROOT) +
  h(2, 'Library', LIBRARY_BLOCK_ID) +
  h(3, 'A shared node', SHARED) +
  h(2, 'Home', HOME) +
  h(3, 'Project', PROJECT) +
  h(4, 'A step', STEP) +
  h(5, 'A detail', DETAIL) +
  `*** [[id:${DETAIL}][A detail]]\n` +
  `*** [[id:${SHARED}][A shared node]]\n` +
  h(3, 'Ana', PERSON) +
  h(3, `Lunch with [[id:${PERSON}][Ana]]`, MENTION) +
  h(3, 'TODO Write the thing  :task:', WRITE, `:status: [[id:${TODO}][Todo]]\n`) +
  h(3, 'In the Mood for Love', FILM, `:director: Directed by [[id:${PERSON}][Ana]]\n`) +
  h(3, 'Open tasks', SEARCH, `:KIND: search\n:QUERY: {"filter":{"kind":"relation","target":"${PROJECT}"}}\n`) +
  h(2, 'Calendar', DAYS_BLOCK_ID) +
  h(3, '2026', YEAR) +
  h(4, '2026-09 September', MONTH) +
  h(5, '2026-09-30 Wednesday', DAY) +
  h(6, 'Something happened', DAY_ROW) +
  h(2, 'Favorites', FAVORITES_BLOCK_ID) +
  `*** [[id:${PROJECT}][Project]]\n` +
  h(2, 'Tags', TAGS) +
  h(3, 'task', TASK, ':COLOR: teal\n') +
  h(4, 'Fields', FIELDS, ':KIND: fields\n') +
  `***** [[ref:${STATUS}][status]]\n` +
  h(3, 'note', NOTE_TAG, ':EXTENDS: task\n') +
  h(2, 'Properties', PROPS) +
  h(3, 'status', STATUS, ':TYPE: text\n:MULTI: false\n:VALUES: fixed\n') +
  h(4, 'Options', OPTIONS, ':KIND: options\n') +
  h(5, 'Todo', TODO) +
  h(5, 'Done', DONE) +
  h(3, 'director', DIRECTOR, ':TYPE: text\n:MULTI: false\n')

async function withWorkspace(fn: (ctx: Ctx, check: (label: string) => void) => void | Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, SOURCE)
    const writer = new OrgWriter(db)
    writer.install()
    expect(writer.render().full).not.toBeNull()
    const check = (label: string) => {
      const saved = writer.render()
      const full = serializeWorkspace(db)
      if (saved.text !== full) {
        const a = saved.text.split('\n')
        const b = full.split('\n')
        const at = a.findIndex((line, i) => line !== b[i])
        expect.fail(
          `${label}: the save differs from a full render at line ${at + 1}\n` +
            `  saved: ${a.slice(Math.max(0, at - 2), at + 3).join('\n         ')}\n` +
            `  full:  ${b.slice(Math.max(0, at - 2), at + 3).join('\n         ')}`,
        )
      }
    }
    // A copy of rows reads the writer's own model, as the session's does.
    await fn({ db, requestOrgSync: () => {}, serializeData: () => writer.currentData() }, check)
    writer.uninstall()
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

const placementOf = (db: Database, blockId: string, parentId: string) =>
  db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(blockId, parentId) as string

const valueBlockOf = (db: Database, holder: string) =>
  db
    .prepare(
      'SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ' +
        'WHERE bp.block_id = ? AND v.ref_block_id IS NOT NULL',
    )
    .pluck()
    .get(holder) as string

describe('a save that reads what changed writes what a full render writes', () => {
  it('reads nothing and writes the same text when nothing changed', () => {
    return withWorkspace((_ctx, check) => check('nothing'))
  })

  it('after text, a note, a task state', () => {
    return withWorkspace((ctx, check) => {
      updateBlock(ctx, STEP, 'A first step', null)
      check('text')
      setBlockNote(ctx, PROJECT, 'Why this matters.')
      check('note')
      setTaskState(ctx, WRITE, 'done')
      check('task')
    })
  })

  it('after other names set, renamed through, swapped and taken by the main name', () => {
    return withWorkspace((ctx, check) => {
      setOtherNames(ctx, SHARED, ['shared', 'the "shared" one'], [])
      check('names set')
      updateBlock(ctx, SHARED, 'A shared node, renamed', null, { labels: 'later' })
      settleLabels(ctx, SHARED)
      check('renamed with names')
      makeMainName(ctx, SHARED, 'shared')
      check('make main')
      updateBlock(ctx, SHARED, 'the "shared" one', null)
      check('main name took another')
      setOtherNames(ctx, SHARED, [], [])
      check('names cleared')
    })
  })

  it('after the text of a block shown in several places', () => {
    return withWorkspace((ctx, check) => {
      updateBlock(ctx, DETAIL, 'A renamed detail', null)
      check('clone text')
      updateBlock(ctx, SHARED, 'A renamed shared node', null)
      check('Library node text')
    })
  })

  it('after rows added, moved, indented and reordered', () => {
    return withWorkspace((ctx, check) => {
      const row = createBlock(ctx, 'A new row', null, HOME, 'zz')
      check('new row')
      movePlacement(ctx, row.placement.id, PROJECT, 'zz')
      check('moved under another row')
      movePlacement(ctx, placementOf(ctx.db, STEP, PROJECT), HOME, 'a0')
      check('moved up a level with its subtree')
      movePlacement(ctx, placementOf(ctx.db, PERSON, HOME), HOME, 'a00')
      check('reordered')
    })
  })

  it('after clones made and removed, pins, and a block filed in the Library', () => {
    return withWorkspace((ctx, check) => {
      createPlacement(ctx, PERSON, PROJECT, 'zz')
      check('clone')
      pinBlock(ctx, STEP)
      check('pin')
      unpinBlock(ctx, STEP)
      check('unpin')
      deleteRendering(ctx, placementOf(ctx.db, PERSON, PROJECT))
      check('clone removed')
      addTag(ctx, STEP, 'task')
      check('tagged, so filed')
    })
  })

  it('after a subtree holding a clone goes to the trash and comes back', () => {
    return withWorkspace((ctx, check) => {
      deleteRendering(ctx, placementOf(ctx.db, STEP, PROJECT))
      check('trashed')
      restoreBlock(ctx, STEP)
      check('restored')
      deleteRendering(ctx, placementOf(ctx.db, PROJECT, HOME))
      check('a pinned block trashed')
    })
  })

  it('after days visited, written in and linked to', () => {
    return withWorkspace((ctx, check) => {
      getOrCreateDate(ctx, 2026, 10, 1)
      check('an empty day')
      const { dayId } = getOrCreateDate(ctx, 2026, 10, 2)
      const row = createBlock(ctx, 'A row on a day', null, dayId, 'a0')
      check('a row on a new day')
      const { dayId: linked } = getOrCreateDate(ctx, 2026, 10, 3)
      updateBlock(ctx, MENTION, `Lunch with [[id:${PERSON}][Ana]] on [[id:${linked}][Saturday]]`, null)
      check('a day linked to')
      updateBlock(ctx, MENTION, `Lunch with [[id:${PERSON}][Ana]]`, null)
      check('the link gone')
      deleteRendering(ctx, row.placement.id)
      check('the day emptied')
      deleteRendering(ctx, placementOf(ctx.db, DAY_ROW, DAY))
      check('the old day emptied')
    })
  })

  it('after tags added, removed, renamed, coloured, extended and deleted', () => {
    return withWorkspace((ctx, check) => {
      addTag(ctx, PROJECT, 'task')
      check('add')
      removeTag(ctx, WRITE, 'task')
      check('remove')
      setTagColor(ctx, TASK, 'red')
      check('colour')
      setClippingsTag(ctx, TASK)
      check('the clippings tag')
      setClippingsTag(ctx, null)
      check('no clippings tag')
      setTagChildTag(ctx, TASK, NOTE_TAG)
      check('a child tag')
      setTagChildTag(ctx, TASK, null)
      check('no child tag')
      setTagExtends(ctx, NOTE_TAG, [])
      check('extends cleared')
      setTagExtends(ctx, NOTE_TAG, ['task'])
      check('extends again')
      renameTag(ctx, 'task', 'todo')
      check('rename')
      replaceTag(ctx, 'todo', 'note')
      check('replace')
      deleteTag(ctx, 'note')
      check('delete')
    })
  })

  it('after values, and a value written as its own line', () => {
    return withWorkspace((ctx, check) => {
      const status = getBlockProperties(ctx, WRITE).find(p => p.propertyId === STATUS)!
      addPropertyValue(ctx, status, 'Done', DONE)
      check('a ref value')
      removePropertyValue(ctx, status.values[0]!.id)
      check('a value removed')
      const director = valueBlockOf(ctx.db, FILM)
      updateBlock(ctx, director, `Shot by [[id:${PERSON}][Ana]]`, null)
      check('the own-line value edited')
      updateBlock(ctx, STEP, `See [[id:${director}][the director]]`, null)
      check('the own-line value linked to')
      updateBlock(ctx, STEP, 'A step', null)
      check('the link gone again')
      createPlacement(ctx, director, HOME, 'zz')
      check('the own-line value placed')
    })
  })

  it('after definitions renamed, retyped, made to collide, and Required', () => {
    return withWorkspace((ctx, check) => {
      updatePropertyDefinition(ctx, DIRECTOR, { name: 'directed by' })
      check('rename')
      updatePropertyDefinition(ctx, STATUS, { valuesMode: 'freeform' })
      check('values mode')
      createPropertyDefinition(ctx, 'Directed By!', 'text', false)
      check('a slug collision')
      updateTagPropertyRequired(ctx, 'task', STATUS, true)
      check('required')
    })
  })

  it('after a field hidden, renamed while hidden, made to collide, and shown (P3)', () => {
    return withWorkspace((ctx, check) => {
      hideBlockField(ctx, WRITE, STATUS)
      check('hidden')
      updatePropertyDefinition(ctx, STATUS, { name: 'state' })
      check('renamed while hidden')
      updatePropertyDefinition(ctx, DIRECTOR, { name: 'State' })
      check('a slug collision while hidden')
      removeTag(ctx, WRITE, 'task')
      check('the tag off, the mark kept')
      addTag(ctx, WRITE, 'task')
      showBlockField(ctx, WRITE, STATUS)
      check('shown')
    })
  })

  it('after a search node made and its query changed', () => {
    return withWorkspace((ctx, check) => {
      setSearchQuery(ctx, SEARCH, { filter: { kind: 'relation', target: PERSON } } as never)
      check('query')
      const row = createBlock(ctx, 'People', null, HOME, 'zz')
      setBlockKind(ctx, row.block.id, 'search')
      check('kind')
    })
  })

  it('after a view set, its field renamed and made to collide, the field trashed, and the view cleared (V1)', () => {
    return withWorkspace((ctx, check) => {
      setBlockView(ctx, HOME, { sort: { by: 'field', propertyId: STATUS, desc: true }, groupPropertyId: DIRECTOR, hideDone: true, showFields: null, showPath: false })
      check('a view')
      setBlockView(ctx, SEARCH, { sort: { by: 'created', propertyId: null, desc: false }, groupPropertyId: null, hideDone: false, showFields: null, showPath: false })
      check('a search node sorted')
      updatePropertyDefinition(ctx, STATUS, { name: 'state' })
      check('its field renamed')
      updatePropertyDefinition(ctx, DIRECTOR, { name: 'State' })
      check('a slug collision')
      setBlockView(ctx, DAY, { sort: null, groupPropertyId: null, hideDone: true, showFields: null, showPath: false })
      check('a day hides done tasks')
      setBlockView(ctx, SEARCH, { sort: { by: 'field', propertyId: STATUS, desc: false }, groupPropertyId: null, hideDone: false, showFields: [DIRECTOR, STATUS], showPath: true })
      check('a search node shows fields and paths')
      updatePropertyDefinition(ctx, STATUS, { name: 'stage' })
      check('a shown field renamed')
      trashBlock(ctx, DIRECTOR)
      check('its group field trashed, a field shown')
      setBlockView(ctx, HOME, null)
      check('cleared')
    })
  })

  it('after a value takes children, loses them, and is shared (FD5)', () => {
    return withWorkspace((ctx, check) => {
      const director = valueBlockOf(ctx.db, FILM)
      const child = createBlock(ctx, 'a note on the director', null, director, 'a0')
      check('a first child under a value')
      createBlock(ctx, 'and another', null, director, 'a1')
      check('a second')
      const status = getBlockProperties(ctx, WRITE).find(p => p.propertyId === DIRECTOR)
      addPropertyValue(ctx, status ?? { id: 'w', blockId: WRITE, propertyId: DIRECTOR }, 'Directed by Ana', director)
      check('shared with a second holder')
      updateBlock(ctx, child.block.id, 'renamed', null)
      check('its child edited')
      deleteRendering(ctx, placementOf(ctx.db, child.block.id, director))
      check('a child deleted')
    })
  })

  it('after a code block made, its code and header changed, cloned, and turned back (C3)', () => {
    return withWorkspace((ctx, check) => {
      setBlockKind(ctx, STEP, 'code')
      check('kind')
      updateBlock(ctx, STEP, `def f():\n    return 1\n* star\n[[id:${PERSON}][Ana]]`, null)
      check('code')
      setCodeHeader(ctx, STEP, 'python')
      check('header')
      createPlacement(ctx, STEP, HOME, 'zz')
      check('cloned')
      updateBlock(ctx, STEP, '\n  print(2)', null)
      check('the first line changed, which names the clone')
      setBlockKind(ctx, STEP, null)
      check('turned back')
    })
  })

  it('after clippings from a PDF: made in page order, one trashed and back, the last one gone, a quote turned back (MD2)', () => {
    return withWorkspace((ctx, check) => {
      updateBlock(ctx, PROJECT, 'Reading [[file:assets/paper.pdf][the paper]]', null)
      check('the row holds a PDF')
      const third = clipPassage(ctx, PROJECT, 'From page three.', '(3 . 0.4213)', 'assets/paper.pdf')
      check('the first clipping, and the row\'s :NOTER_DOCUMENT:')
      const first = clipPassage(ctx, PROJECT, 'From page one, with a * star.', '1', 'assets/paper.pdf')
      check('a clipping before it')
      trashBlock(ctx, first.block.id)
      check('one trashed')
      restoreBlock(ctx, first.block.id)
      check('and back')
      updateBlock(ctx, third.block.id, 'The passage, edited.', null)
      check('a passage edited')
      createPlacement(ctx, third.block.id, HOME, 'zz')
      check('a clipping cloned')
      setBlockKind(ctx, third.block.id, null)
      check('a quote turned back, its place gone')
      trashBlock(ctx, first.block.id)
      check('the last clipping gone: no :NOTER_DOCUMENT:')
    })
  })

  it('after a copy, a paste, a cut pasted, a Duplicate and an undo (docs/plans/rows-on-the-clipboard.md)', () => {
    return withWorkspace((ctx, check) => {
      const copied = (blockId: string, parentId: string, mode: 'copy' | 'cut' = 'copy') =>
        JSON.stringify(copyRows(ctx, { rows: [{ placementId: placementOf(ctx.db, blockId, parentId), blockId }], mode }).payload)
      const pasted = pasteRows(ctx, { target: { kind: 'end', parentId: HOME }, payload: copied(PROJECT, HOME), text: '' })
      check('pasted')
      const cut = copied(PERSON, HOME, 'cut')
      deleteRendering(ctx, placementOf(ctx.db, PERSON, HOME))
      check('cut')
      pasteRows(ctx, { target: { kind: 'end', parentId: PROJECT }, payload: cut, text: '' })
      check('the cut pasted')
      duplicateRows(ctx, { rows: [{ placementId: placementOf(ctx.db, STEP, PROJECT), blockId: STEP }] })
      check('duplicated')
      undoPasteRows(ctx, pasted.receipt)
      check('the paste undone')
    })
  })

  it('after a trail kept, its ends renamed and put back, its path replaced, and the Keep undone (TQ3)', () => {
    return withWorkspace((ctx, check) => {
      const kept = keepTrail(ctx, {
        from: MENTION,
        to: PERSON,
        path: { stops: [MENTION, PERSON], hops: [{ kind: 'link', reason: 'mentions' }] },
      })
      check('kept')
      const receipt = relabelRenameOf(ctx, PERSON, 'Ana Lima')
      check('an end renamed')
      restoreLabels(ctx, receipt)
      updateBlock(ctx, PERSON, 'Ana', null, { labels: 'keep' })
      check('the rename undone')
      replaceTrailPath(ctx, {
        trailId: kept.trailId,
        path: { stops: [MENTION, PERSON], hops: [{ kind: 'meaning', reason: 'close in meaning', score: 0.91 }] },
      })
      check('the path replaced')
      undoPasteRows(ctx, kept.pasted.receipt)
      check('the Keep undone')
    })
  })
})

/** A rename of `id` to `text`, its labels following at once; what they changed. */
function relabelRenameOf(ctx: Ctx, id: string, text: string): RelabelReceipt {
  updateBlock(ctx, id, text, null, { labels: 'later' })
  const receipt = settleLabels(ctx, id)
  expect(receipt).not.toBeNull()
  return receipt!
}

describe('a tag change writes what it touches (P3)', () => {
  it('a binding renders the tag\'s own headings alone, however many blocks carry it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      for (const id of [PROJECT, STEP, DETAIL, PERSON, MENTION, FILM]) addTag(ctx, id, 'task')
      const writer = new OrgWriter(db)
      writer.install()
      writer.render()
      addTagProperty(ctx, 'task', DIRECTOR)
      const saved = writer.render()
      expect(saved.text).toBe(serializeWorkspace(db))
      // The definition's heading and its new line in Fields. Before P3 each
      // of the seven blocks carrying #task took an empty row and rendered.
      expect(saved.rendered).toBeLessThanOrEqual(3)
      removeTagProperty(ctx, 'task', DIRECTOR)
      expect(writer.render().rendered).toBeLessThanOrEqual(3)
      writer.uninstall()
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('what a write changed (E5, docs/efficiency-audit.md)', () => {
  it('records nothing for a write that changes nothing the file holds, and the rest as before', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      let asked = 0
      const ctx: Ctx = { db, requestOrgSync: () => { asked++ } }
      const writer = new OrgWriter(db)
      writer.install()
      writer.render()
      expect(writer.changed()).toBe(false)
      // Rows written as they were: an update, and an upsert of the same value.
      db.prepare('UPDATE blocks SET content = content, updated_at = updated_at WHERE id = ?').run(STEP)
      db.prepare('UPDATE placements SET position = position WHERE block_id = ?').run(STEP)
      expect(writer.changed()).toBe(false)
      // A day found asks for no save; a day made does.
      getOrCreateDate(ctx, 2026, 9, 30)
      expect(asked).toBe(0)
      expect(writer.changed()).toBe(false)
      getOrCreateDate(ctx, 2026, 10, 1)
      expect(asked).toBe(1)
      expect(writer.changed()).toBe(true)
      expect(writer.render().text).toBe(serializeWorkspace(db))
      expect(writer.changed()).toBe(false)
      // A column changed is a change, as before.
      updateBlock(ctx, STEP, 'A step, retold', null)
      expect(writer.changed()).toBe(true)
      writer.render()
      // The tables read whole name no block, and still stale the file.
      db.prepare('UPDATE tag_properties SET required = 1 - required WHERE tag = ?').run('task')
      expect(writer.changed()).toBe(true)
      expect(writer.render().text).toBe(serializeWorkspace(db))
      db.prepare('INSERT OR REPLACE INTO org_preamble (id, text) VALUES (1, ?)').run('#+TITLE: Notes')
      expect(writer.changed()).toBe(true)
      expect(writer.render().text).toBe(serializeWorkspace(db))
      expect(writer.changed()).toBe(false)
      writer.uninstall()
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('a random walk over the same operations', () => {
  it('2,000 steps, each save equal to a full render', async () => {
    await withWorkspace(async (ctx, check) => {
      // Mulberry32: the same walk on every run.
      let seed = 0x5eed
      const random = () => {
        seed = (seed + 0x6d2b79f5) | 0
        let t = seed
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      }
      const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)]!
      // Every list the walk picks from is in the order its rows came, so
      // the seed makes the same walk each run: by id, which a new row
      // takes at random, each run walked another path, and its clipboard
      // steps fell under the floor below about one run in eight.
      const live = () =>
        ctx.db
          .prepare(
            'SELECT b.id FROM blocks b JOIN placements p ON p.block_id = b.id ' +
              "WHERE b.id NOT IN (SELECT block_id FROM trash) AND b.kind IS NULL AND p.parent_id IN (SELECT id FROM blocks WHERE kind IS NULL) " +
              'AND b.id NOT IN (SELECT id FROM property_definitions) AND b.id NOT IN (SELECT block_id FROM placements WHERE parent_id = ?) ' +
              'AND b.id NOT LIKE ? ORDER BY b.rowid',
          )
          .pluck()
          .all(TAGS, '00000000-%') as string[]
      const placements = () =>
        ctx.db
          .prepare(
            'SELECT p.id FROM placements p JOIN blocks b ON b.id = p.block_id ' +
              "WHERE b.id NOT IN (SELECT block_id FROM trash) AND b.id NOT LIKE '00000000-%' AND p.parent_id != ? " +
              'AND b.id NOT IN (SELECT id FROM property_definitions) ORDER BY p.rowid',
          )
          .pluck()
          .all(TAGS) as string[]
      const trashed = () => ctx.db.prepare('SELECT block_id FROM trash ORDER BY rowid').pluck().all() as string[]
      let n = 0
      const pastes: PasteReceipt[] = []
      // The clipboard steps that went through, so a walk that only ever refuses them fails.
      let clipboardSteps = 0
      const ops: Array<() => void> = [
        () => updateBlock(ctx, pick(live()), `Text ${n}`, null),
        () => updateBlock(ctx, pick(live()), `Link to [[id:${pick(live())}][x]] ${n}`, null),
        () => createBlock(ctx, `Row ${n}`, null, pick([HOME, ...live()]), `n${String(n).padStart(5, '0')}`),
        () => movePlacement(ctx, pick(placements()), pick([HOME, ...live()]), `m${String(n).padStart(5, '0')}`),
        () => createPlacement(ctx, pick(live()), pick([HOME, ...live()]), `c${String(n).padStart(5, '0')}`),
        () => deleteRendering(ctx, pick(placements())),
        () => restoreBlock(ctx, pick(trashed())),
        () => addTag(ctx, pick(live()), pick(['task', 'note', 'idea'])),
        () => removeTag(ctx, pick(live()), pick(['task', 'note', 'idea'])),
        () => setBlockNote(ctx, pick(live()), random() < 0.5 ? '' : `Note ${n}`),
        // Other names (docs/plans/other-names.md): set, and swapped with the text.
        () => setOtherNames(ctx, pick(live()), random() < 0.3 ? [] : [`Name ${n}`, `Other ${n}`], []),
        () => {
          const id = pick(live())
          const names = getBlock(ctx, id).aliases ?? []
          if (names.length > 0) makeMainName(ctx, id, pick(names))
        },
        () => setTaskState(ctx, pick(live()), pick(['todo', 'done', null] as const)),
        () => pinBlock(ctx, pick(live())),
        () => {
          const { dayId } = getOrCreateDate(ctx, 2026, 10, 1 + Math.floor(random() * 5))
          if (random() < 0.5) createBlock(ctx, `Day row ${n}`, null, dayId, `d${String(n).padStart(5, '0')}`)
        },
        () => {
          const rows = getBlockProperties(ctx, pick(live())).filter(p => p.propertyId === STATUS)
          if (rows.length > 0) addPropertyValue(ctx, rows[0]!, pick(['Todo', 'Done']), pick([TODO, DONE]))
        },
        () => updatePropertyDefinition(ctx, DIRECTOR, { name: pick(['director', 'directed by', 'status']) }),
        () => setTagColor(ctx, TASK, pick(['red', 'teal', 'blue'])),
        () => setClippingsTag(ctx, random() < 0.5 ? TASK : null),
        () => setTagChildTag(ctx, TASK, random() < 0.5 ? NOTE_TAG : null),
        // A tag replaced by another (docs/plans/tag-deletion.md); a pick of
        // one tag twice, or of one gone, is refused.
        () => {
          try {
            replaceTag(ctx, pick(['note', 'idea']), pick(['note', 'idea', 'task']))
          } catch {
            // Refused: nothing written.
          }
        },
        () => hideBlockField(ctx, pick(live()), STATUS),
        () => showBlockField(ctx, pick(live()), STATUS),
        () => (random() < 0.5 ? addTagProperty : removeTagProperty)(ctx, 'note', DIRECTOR),
        // Code blocks (C3): made, written, named a language, and turned back.
        () => {
          const id = pick(live())
          setBlockKind(ctx, id, 'code')
          updateBlock(ctx, id, `line ${n}\n  * star\n[[id:${pick(live())}][x]]\n`, null)
          if (random() < 0.5) setCodeHeader(ctx, id, pick(['python', 'sh :results output', null]))
        },
        () => {
          const codes = ctx.db
            .prepare("SELECT id FROM blocks WHERE kind = 'code' AND id NOT IN (SELECT block_id FROM trash) ORDER BY rowid")
            .pluck()
            .all() as string[]
          if (codes.length > 0) setBlockKind(ctx, pick(codes), null)
        },
        // Clippings (MD2): a row given a PDF, a passage clipped under it in
        // page order, a quote turned back.
        () => {
          const host = pick(live())
          if (random() < 0.3) updateBlock(ctx, host, `Paper ${n} [[file:assets/paper-${n % 3}.pdf][paper.pdf]]`, null)
          clipPassage(ctx, host, `Passage ${n}\n* star [[id:${pick(live())}][x]]`, `(${1 + (n % 4)} . 0.${n % 10})`, `assets/paper-${n % 3}.pdf`)
        },
        () => {
          const quotes = ctx.db
            .prepare("SELECT id FROM blocks WHERE kind = 'quote' AND id NOT IN (SELECT block_id FROM trash) ORDER BY rowid")
            .pluck()
            .all() as string[]
          if (quotes.length > 0) setBlockKind(ctx, pick(quotes), null)
        },
        // Rows on the clipboard: copied, cut and pasted, as clones, duplicated, undone.
        () => {
          const placement = pick(placements())
          const blockId = ctx.db.prepare('SELECT block_id FROM placements WHERE id = ?').pluck().get(placement) as string
          const mode = random() < 0.3 ? 'cut' : 'copy'
          const payload = JSON.stringify(copyRows(ctx, { rows: [{ placementId: placement, blockId }], mode }).payload)
          if (mode === 'cut') deleteRendering(ctx, placement)
          pastes.push(
            pasteRows(ctx, { target: { kind: 'end', parentId: pick([HOME, ...live()]) }, payload, text: '', asClones: random() < 0.2 })
              .receipt,
          )
          clipboardSteps++
        },
        () => {
          const placement = pick(placements())
          const blockId = ctx.db.prepare('SELECT block_id FROM placements WHERE id = ?').pluck().get(placement) as string
          pastes.push(duplicateRows(ctx, { rows: [{ placementId: placement, blockId }] }).receipt)
          clipboardSteps++
        },
        () => {
          const receipt = pastes.pop()
          if (receipt !== undefined) undoPasteRows(ctx, receipt)
          if (receipt !== undefined) clipboardSteps++
        },
        () =>
          pastes.push(
            pasteRows(ctx, {
              target: { kind: 'end', parentId: pick([HOME, ...live()]) },
              payload: null,
              text: `- pasted ${n}\n  - [[id:${pick(live())}][x]] under\n- next ${n}`,
            }).receipt,
          ),
      ]
      for (n = 0; n < 2000; n++) {
        // A statement's native memory goes back when the process yields, as
        // the app does between requests; a loop that never yields keeps it.
        if (n % 100 === 0) await new Promise(resolve => setImmediate(resolve))
        try {
          pick(ops)()
        } catch {
          // A refused operation (a move into its own subtree, a name taken)
          // changes nothing, or rolls back what it began.
        }
        check(`step ${n}`)
      }
      expect(clipboardSteps).toBeGreaterThan(100)
      // And the links table kept through all of it, as a parse of every text reads them (EA5).
      const links = linkRows(ctx.db)
      expect(links.table).toEqual(links.texts)
    })
  }, 120_000)
})
