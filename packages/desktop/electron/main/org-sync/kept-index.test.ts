// P1's guarantee (docs/plans/p1-index-outlives-launch.md): an index opened
// without a load writes the same files, and holds the same graph, as a
// rebuild of those files. Each case drives a session through the services,
// writes the files as a save does, and opens them twice: the kept index,
// and a fresh one built from the files. Both read one folder, so the fresh
// one finds positions and widths in its `.aleph/` (V2), and the trash in
// its `trash.org` (EA4).

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { markIndexDirty } from '../org-file-state.js'
import { openWorkspaceIndex, writeWorkspaceFiles, type LaunchPath } from '../open-workspace.js'
import {
  addPropertyValue,
  addTag,
  addTagProperty,
  createBlock,
  createPropertyDefinition,
  deletePropertyDefinition,
  deleteTag,
  getBlockProperties,
  getOrCreateDate,
  hideBlockField,
  removePropertyValue,
  removeTag,
  searchBlocks,
  setBlockNote,
  setTaskState,
  updateBlock,
} from '../services/blocks.js'
import type { Ctx } from '../services/context.js'
import { setCodeHeader } from '../services/code-blocks.js'
import { clipPassage } from '../services/clippings.js'
import { trashBlock } from '../services/trash.js'
import { deleteRendering } from '../services/delete-rendering.js'
import { createPlacement, movePlacement } from '../services/placements.js'
import { duplicateRows, pasteRows, undoPasteRows } from '../services/paste-rows.js'
import { copyRows } from '../services/rows-clipboard.js'
import { CODE_KIND, QUOTE_KIND, parseOrgDate, type PasteReceipt } from '@aleph/shared'
import { setBlockKind, setSearchQuery } from '../services/search.js'
import { setBlockView } from '../services/views.js'
import { keepTrail, replaceTrailPath } from '../services/trail-keep.js'
import { setDatePropertyValue } from '../services/date-values.js'
import { saveGraphPositions } from '../services/graph.js'
import { setAssetWidth } from '../services/asset-widths.js'
import { readCalendarBlocks } from '../services/calendar-blocks.js'
import { settleCounts } from '../services/kept-counts.js'
import { deleteForGood, readTrashWindows } from '../services/trash-view.js'
import { restoreBlock } from '../services/trash.js'
import { WorkspaceCopies } from '../workspace-files.js'
import { loadWorkspace } from './load.js'
import { renderWorkspace, serializeWorkspace } from './sync.js'
import { renderTrash } from './trash-render.js'

const STAMP = '[2026-09-30 Wed 12:00]'
const HOME = '00000000-0000-0000-0000-000000000008'
const TASK = 'fa000000-0000-4000-a000-000000000001'
const STATUS = 'fb000000-0000-4000-a000-000000000001'
const TODO = 'fc000000-0000-4000-a000-000000000001'
const DONE = 'fc000000-0000-4000-a000-000000000003'
const PROJECT = 'fd000000-0000-4000-a000-000000000001'
const STEP = 'fd000000-0000-4000-a000-000000000002'
const DETAIL = 'fd000000-0000-4000-a000-000000000003'
const PERSON = 'fd000000-0000-4000-a000-000000000004'
const MENTION = 'fd000000-0000-4000-a000-000000000005'
const WRITE = 'fd000000-0000-4000-a000-000000000006'
const TEMPLATE_ROW = 'fe000000-0000-4000-a000-000000000009'

const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`

// A project with a step and a detail under it; a person mentioned from
// another row; a #task with a status field, Todo and Done, a template row,
// and a task carrying it.
const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', HOME) +
  h(3, 'Project', PROJECT) +
  h(4, 'A step', STEP) +
  h(5, 'A detail', DETAIL) +
  h(3, 'Ana', PERSON) +
  h(3, `Lunch with [[id:${PERSON}][Ana]]`, MENTION) +
  h(3, 'TODO Write the thing  :task:', WRITE, `:status: [[id:${TODO}][Todo]]\n`) +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'task', TASK, `:COLOR: teal\n:TASK: on\n:TASK_FIELD: [[id:${STATUS}][status]]\n:TASK_DONE: [[id:${DONE}][Done]]\n:TASK_TODO: [[id:${TODO}][Todo]]\n`) +
  h(4, 'Fields', 'fe000000-0000-4000-a000-000000000001', ':KIND: fields\n') +
  `***** [[ref:${STATUS}][status]]\n` +
  h(4, 'Template', 'fe000000-0000-4000-a000-000000000003', ':KIND: template\n') +
  h(5, 'Checklist', TEMPLATE_ROW) +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'status', STATUS, ':TYPE: text\n:MULTI: false\n:VALUES: fixed\n') +
  h(4, 'Options', 'fe000000-0000-4000-a000-000000000002', ':KIND: options\n') +
  h(5, 'Todo', TODO) +
  h(5, 'Done', DONE)

/** The graph as the index holds it, without ids and times a load mints. */
function snapshot(db: Database) {
  const all = <T>(sql: string) => db.prepare(sql).all() as T[]
  // A Date value's block holds its stamp and is written as the stamp alone,
  // so a rebuild gives it a new id, as it gives a line holding pills one
  // (docs/plans/datetime.md, DT1). Such a block reads as its stamp.
  const stamps = new Set(
    all<{ id: string; content: string }>(
      'SELECT id, content FROM blocks WHERE id NOT IN (SELECT block_id FROM placements)',
    )
      .filter(b => parseOrgDate(b.content) !== null)
      .map(b => b.id),
  )
  // A year, month or day the file leaves out is the index's own, kept with
  // its id through opens and rebuilds (`keepCalendarBlocks`), as a
  // placement's id is: a fresh index of the files has none.
  const files = renderWorkspace(db)
  const ownDays = new Set(readCalendarBlocks(db).map(c => c.id).filter(id => !files.written.has(id)))
  const blocks = all<Record<string, unknown>>(
    'SELECT id, content, kind, template_tag, template_source_id, note, task_state, code_header, clip_place, clip_document FROM blocks ORDER BY id',
  )
    .filter(b => !ownDays.has(b.id as string))
    .map(b => (stamps.has(b.id as string) ? { ...b, id: 'a stamp' } : b))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  // Ties broken by insertion, as the writer breaks them: seeding an anchor
  // the file lacks can give it a position another row already has.
  const children = all<{ parent_id: string; block_id: string; is_reference: number }>(
    'SELECT parent_id, block_id, is_reference FROM placements ORDER BY parent_id, position, rowid',
  )
    .filter(r => !ownDays.has(r.block_id))
    .map(r => `${r.parent_id} > ${r.block_id}${r.is_reference === 1 ? ' (ref)' : ''}`)
  const tags = all<{ block_id: string; tag: string }>('SELECT block_id, tag FROM block_tags ORDER BY 1, 2').map(
    r => `${r.block_id} #${r.tag}`,
  )
  const properties = all<{ block_id: string; key: string; property_id: string | null; source: string }>(
    'SELECT block_id, key, property_id, source FROM block_properties ORDER BY 1, 2, 3',
  ).map(r => `${r.block_id} ${r.key} ${r.property_id ?? '-'} ${r.source}`)
  const values = all<{ block_id: string; value: string; ref_block_id: string | null }>(
    'SELECT bp.block_id, v.value, v.ref_block_id FROM block_property_values v ' +
      'JOIN block_properties bp ON bp.id = v.property_id ORDER BY 1, v.position, 2',
  ).map(r => `${r.block_id} = ${r.value} ${r.ref_block_id === null ? '-' : stamps.has(r.ref_block_id) ? 'a stamp' : r.ref_block_id}`)
  const hidden = all<{ block_id: string; property_id: string }>(
    'SELECT block_id, property_id FROM block_hidden_fields ORDER BY 1, 2',
  ).map(r => `${r.block_id} hides ${r.property_id}`)
  // The trash whole, to the minute the trash file keeps when each went
  // (EA4), and positions and widths: a fresh index reads them from the
  // folder (V2).
  const trash = all<{ block_id: string; trashed_at: number; root_id: string | null }>(
    'SELECT block_id, trashed_at, root_id FROM trash ORDER BY 1',
  ).map(r => `${r.block_id} at ${Math.floor(r.trashed_at / 60_000)}${r.root_id === null ? '' : ` with ${r.root_id}`}`)
  const positions = all<{ node_id: string; x: number; y: number }>(
    'SELECT node_id, x, y FROM graph_node_positions ORDER BY 1',
  ).map(r => `${r.node_id} [${r.x}, ${r.y}]`)
  const widths = all<{ block_id: string; path: string; width: number }>(
    'SELECT block_id, path, width FROM asset_widths ORDER BY 1, 2',
  ).map(r => `${r.block_id} ${r.path} ${r.width}`)
  // A trail's question (TQ3), as its drawer names it.
  const trails = all<Record<string, unknown>>(
    'SELECT block_id, from_id, from_label, to_id, to_label FROM block_trails ORDER BY 1',
  )
  // A search node's question, as its drawer's `:QUERY:` names it.
  const queries = all<Record<string, unknown>>('SELECT block_id, query_json FROM block_search_queries ORDER BY 1')
  // The links every text holds (EA5), a value's by its holder: a load gives
  // a value row a new id.
  const links = all<{ source_kind: string; source_id: string; holder: string | null; kind: string; target: string; sole: number }>(
    `SELECT l.source_kind, l.source_id, bp.block_id AS holder, l.kind, l.target, l.sole FROM block_links l
       LEFT JOIN block_property_values v ON l.source_kind = 'value' AND v.id = l.source_id
       LEFT JOIN block_properties bp ON bp.id = v.property_id`,
  )
    .map(r => {
      const source = r.source_kind === 'value' ? `a value of ${r.holder}` : `${r.source_kind} ${stamps.has(r.source_id) ? 'a stamp' : r.source_id}`
      return `${source}: ${r.kind} ${r.target}${r.sole === 1 ? ' (sole)' : ''}`
    })
    .sort()
  // A list's view (V1), as the file names it.
  const views = all<Record<string, unknown>>(
    'SELECT block_id, sort_by, sort_property_id, sort_desc, group_property_id, hide_done, show_fields, show_path FROM block_views ORDER BY 1',
  )
  const settings = [
    ...all<Record<string, unknown>>('SELECT * FROM tag_colors ORDER BY 1'),
    ...all<Record<string, unknown>>('SELECT * FROM tag_extends ORDER BY 1, 2'),
    ...all<Record<string, unknown>>('SELECT * FROM tag_tasks ORDER BY 1'),
    ...all<Record<string, unknown>>('SELECT * FROM tag_clippings ORDER BY 1'),
    ...all<Record<string, unknown>>('SELECT * FROM tag_children ORDER BY 1'),
    ...all<Record<string, unknown>>(
      'SELECT id, type, multi, values_mode, suggest_saved FROM property_definitions ORDER BY 1',
    ),
  ]
  // The counts search and the Tags page read (EA8), settled as a read
  // settles them.
  settleCounts(db)
  const carriers = all<{ tag: string; count: number }>('SELECT tag, count FROM tag_carriers ORDER BY 1').map(r => `${r.tag} ${r.count}`)
  const places = all<{ block_id: string; places: number; filed: number }>('SELECT block_id, places, filed FROM block_places ORDER BY 1')
    .filter(r => !ownDays.has(r.block_id))
    .map(r => `${r.block_id} ${r.places}${r.filed === 1 ? ' filed' : ''}`)
  const ctx: Ctx = { db, requestOrgSync: () => {} }
  const found = (q: string) => searchBlocks(ctx, q).map(b => b.block.id).sort()
  return {
    carriers,
    places,
    file: files.text,
    trashFile: renderTrash(db, files.written).text,
    listed: readTrashWindows(ctx, [[0, Number.MAX_SAFE_INTEGER]])[0]!.rows.map(e => e.ids.join(' ')),
    blocks,
    children,
    tags,
    properties,
    values,
    hidden,
    views,
    trails,
    queries,
    links,
    trash,
    positions,
    widths,
    settings,
    search: { step: found('step'), detail: found('detail'), ana: found('Ana') },
  }
}

/**
 * `act` on a first open, the file written as the flusher writes it, and the
 * folder's copies as the session writes them; then the kept index and a
 * fresh rebuild of that folder, side by side.
 */
function session(...acts: Array<(ctx: Ctx) => void>): {
  path: LaunchPath
  kept: ReturnType<typeof snapshot>
  rebuilt: ReturnType<typeof snapshot>
} {
  return sessionOf(SOURCE, ...acts)
}

/** `session`, from another first file. */
function sessionOf(source: string, ...acts: Array<(ctx: Ctx) => void>): {
  path: LaunchPath
  kept: ReturnType<typeof snapshot>
  rebuilt: ReturnType<typeof snapshot>
} {
  const root = mkdtempSync(join(tmpdir(), 'aleph-kept-index-'))
  const opts = { load: (db: Database, content: string, trash: string) => loadWorkspace(db, content, { trash }), loadVersion: 'b' }
  const open = (dir: string) => {
    const opened = openWorkspaceIndex(dir, org, opts)
    if (!opened.ok) throw opened.error
    return opened
  }
  const org = join(root, 'w.org')
  try {
    writeFileSync(org, source)
    for (const act of acts) {
      const db = open(join(root, 'kept')).db
      const copies = new WorkspaceCopies(db, root)
      copies.install()
      act({ db, requestOrgSync: () => markIndexDirty(db) })
      writeWorkspaceFiles(db, org, 'b')
      copies.close()
      db.close()
    }

    const again = open(join(root, 'kept'))
    const kept = snapshot(again.db)
    again.db.close()
    const fresh = open(join(root, 'rebuilt')).db
    const rebuilt = snapshot(fresh)
    fresh.close()
    return { path: again.path, kept, rebuilt }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

/** Each part of the two snapshots, with only what differs spelled out. */
function expectSame(kept: ReturnType<typeof snapshot>, rebuilt: ReturnType<typeof snapshot>): void {
  const lines = (v: unknown): string[] =>
    Array.isArray(v) ? v.map(x => (typeof x === 'string' ? x : JSON.stringify(x))) : [JSON.stringify(v)]
  const diffs: string[] = []
  for (const key of Object.keys(rebuilt) as Array<keyof typeof rebuilt>) {
    if (key === 'file' || key === 'trashFile') {
      if (kept[key] !== rebuilt[key]) diffs.push(`${key}: the two indexes write different text`)
      continue
    }
    const k = lines(kept[key])
    const r = lines(rebuilt[key])
    const onlyKept = k.filter(x => !r.includes(x))
    const onlyRebuilt = r.filter(x => !k.includes(x))
    if (onlyKept.length === 0 && onlyRebuilt.length === 0 && k.join() !== r.join()) {
      diffs.push(`${key}, in another order:\n  kept: ${k.join('\n        ')}\n  rebuilt: ${r.join('\n           ')}`)
    } else if (onlyKept.length > 0 || onlyRebuilt.length > 0) {
      diffs.push(`${key}:\n  only kept: ${onlyKept.join('\n             ')}\n  only rebuilt: ${onlyRebuilt.join('\n                ')}`)
    }
  }
  expect(diffs.join('\n')).toBe('')
}

const placementOf = (ctx: Ctx, blockId: string, parentId: string) =>
  ctx.db
    .prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?')
    .pluck()
    .get(blockId, parentId) as string

describe('an index opened without a load is the one a rebuild makes', () => {
  // The load's clone repairs (./clone-repairs.ts) are part of what a
  // rebuild makes, so a kept index already carries them.
  it('after a load that turned a sole-link row into a clone and a day clone into a link', () => {
    const DAY = 'fd000000-0000-4000-a000-000000000010'
    const withRepairs =
      SOURCE.replace(
        h(5, 'A detail', DETAIL),
        h(5, 'A detail', DETAIL) + h(4, `[[id:${PERSON}][Ana]]`, 'fd000000-0000-4000-a000-000000000011') +
          `**** [[ref:${DAY}][24]]\n`,
      ) +
      h(2, 'Calendar', '00000000-0000-0000-0000-000000000003') +
      h(3, '2026', 'fd000000-0000-4000-a000-000000000012') +
      h(4, '2026-09 September', 'fd000000-0000-4000-a000-000000000013') +
      h(5, '2026-09-24 Thursday', DAY)
    const { path, kept, rebuilt } = sessionOf(withRepairs, ctx => {
      updateBlock(ctx, STEP, 'A first step', null)
    })
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
    expect(kept.file).toContain('Thursday, 24 September')
    expect(kept.file).not.toContain('fd000000-0000-4000-a000-000000000011')
  })

  it('after Date values: a day link from before DT1, a pick with a time and an end (DT1)', () => {
    const MEETING = 'fd000000-0000-4000-a000-000000000020'
    const DAY = 'fd000000-0000-4000-a000-000000000021'
    const HORA = 'fd000000-0000-4000-a000-000000000022'
    const dated =
      SOURCE.replace(h(3, 'Ana', PERSON), h(3, 'Ana', PERSON) + h(3, 'Meeting', MEETING, `:hora: [[id:${DAY}][2026-09-24]]\n`)) +
      h(2, 'Calendar', '00000000-0000-0000-0000-000000000003') +
      h(3, '2026', 'fd000000-0000-4000-a000-000000000023') +
      h(4, '2026-09 September', 'fd000000-0000-4000-a000-000000000024') +
      h(5, '2026-09-24 Thursday', DAY) +
      h(3, 'hora', HORA, ':TYPE: date\n:MULTI: true\n')
    // The definition goes under Properties, where definitions load from.
    const source = dated.replace(h(3, 'hora', HORA, ':TYPE: date\n:MULTI: true\n'), '').replace(
      h(2, 'Properties', '00000000-0000-0000-0000-000000000005'),
      h(2, 'Properties', '00000000-0000-0000-0000-000000000005') + h(3, 'hora', HORA, ':TYPE: date\n:MULTI: true\n'),
    )
    const { path, kept, rebuilt } = sessionOf(
      source,
      ctx => {
        const field = getBlockProperties(ctx, MEETING).find(p => p.propertyId === HORA)!
        setDatePropertyValue(ctx, field.values[0]!.id, '2026-09-24T14:00/2026-09-24T15:30')
      },
      ctx => {
        const field = getBlockProperties(ctx, MEETING).find(p => p.propertyId === HORA)!
        const added = addPropertyValue(ctx, field, '', null)
        setDatePropertyValue(ctx, added.id, '2026-10-01/2026-10-03')
      },
    )
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
    expect(kept.file).toContain(':hora: <2026-09-24 Thu 14:00-15:30>\n:hora+: <2026-10-01 Thu>--<2026-10-03 Sat>\n')
  })

  it('after edits: text, a new row, a tag, a value, a task ticked', () => {
    const { path, kept, rebuilt } = session(ctx => {
      updateBlock(ctx, STEP, 'A first step', null)
      createBlock(ctx, 'A new row', null, HOME, 'zz')
      addTag(ctx, PROJECT, 'task')
      const status = getBlockProperties(ctx, PROJECT).find(p => p.propertyId === STATUS)!
      addPropertyValue(ctx, status, 'Done', DONE)
      setTaskState(ctx, WRITE, 'done')
    })
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
  })

  it('after a block with rows under it goes to the trash', () => {
    const { path, kept, rebuilt } = session(ctx => {
      deleteRendering(ctx, placementOf(ctx, STEP, PROJECT))
    })
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
    expect(kept.search.detail).toEqual([])
  })

  it('after a block something links to goes to the trash', () => {
    const { path, kept, rebuilt } = session(ctx => {
      deleteRendering(ctx, placementOf(ctx, PERSON, HOME))
    })
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
  })

  it('after a clone, and a tag taken off', () => {
    const { path, kept, rebuilt } = session(ctx => {
      createPlacement(ctx, DETAIL, HOME, 'zz')
      removeTag(ctx, WRITE, 'task')
    })
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
  })

  it('after visiting a day and leaving it empty, and writing on another', () => {
    const { path, kept, rebuilt } = session(ctx => {
      getOrCreateDate(ctx, 2026, 9, 12)
      const { dayId } = getOrCreateDate(ctx, 2026, 9, 13)
      createBlock(ctx, 'Something happened', null, dayId, 'a0')
    })
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
  })

  it('after a tag comes off a block holding its value, then another session puts it back', () => {
    const { path, kept, rebuilt } = session(
      ctx => removeTag(ctx, WRITE, 'task'),
      ctx => addTag(ctx, WRITE, 'task'),
    )
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
  })

  it('after an option a value points at goes to the trash', () => {
    const { path, kept, rebuilt } = session(ctx => {
      deleteRendering(ctx, placementOf(ctx, TODO, 'fe000000-0000-4000-a000-000000000002'))
    })
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
  })

  it('after a note, a move, and a row trashed in a second session', () => {
    const { path, kept, rebuilt } = session(
      ctx => {
        setBlockNote(ctx, PROJECT, 'Why this matters.\n\nA second paragraph.')
        movePlacement(ctx, placementOf(ctx, DETAIL, STEP), PROJECT, 'zz')
      },
      ctx => deleteRendering(ctx, placementOf(ctx, STEP, PROJECT)),
    )
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
    expect(kept.search.detail).toEqual([DETAIL])
  })

  it('after positions saved, images resized, and rows with widths trashed, one deleted for good (V2)', () => {
    const { path, kept, rebuilt } = session(
      ctx => {
        saveGraphPositions(ctx, [
          { nodeId: PERSON, x: 10.4, y: -3.6 },
          { nodeId: 'tag:task', x: 1, y: 2 },
        ])
        setAssetWidth(ctx, PROJECT, 'assets/a.png', 320)
        setAssetWidth(ctx, STEP, 'assets/b.png', 200)
        setAssetWidth(ctx, DETAIL, 'assets/c.png', 100)
        setAssetWidth(ctx, MENTION, 'assets/d.png', 50)
      },
      ctx => {
        deleteRendering(ctx, placementOf(ctx, STEP, PROJECT))
        trashBlock(ctx, MENTION)
      },
      ctx => deleteForGood(ctx, [MENTION]),
    )
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
    expect(kept.positions).toEqual([`${PERSON} [10, -4]`, 'tag:task [1, 2]'])
    // A trashed row keeps its width for a restore, and so does the row under
    // it, which the trash holds with it since EA4; the row deleted for good
    // loses its.
    expect(kept.widths).toEqual([`${PROJECT} assets/a.png 320`, `${STEP} assets/b.png 200`, `${DETAIL} assets/c.png 100`])
    expect(kept.trash.map(t => t.split(' ')[0]).sort()).toEqual([STEP, DETAIL].sort())
    expect(kept.trash.find(t => t.startsWith(DETAIL))).toContain(`with ${STEP}`)
  })

  it('after a field emptied, and a tag field hidden on one block (P3)', () => {
    const { path, kept, rebuilt } = session(ctx => {
      const status = getBlockProperties(ctx, WRITE).find(p => p.propertyId === STATUS)!
      removePropertyValue(ctx, status.values[0]!.id)
      addTag(ctx, PROJECT, 'task')
      hideBlockField(ctx, PROJECT, STATUS)
    })
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
    expect(kept.properties).toEqual([])
    expect(kept.hidden).toEqual([`${PROJECT} hides ${STATUS}`])
  })

  it('after a hidden field\'s definition goes to the trash, by a rebuild', () => {
    const { path, kept, rebuilt } = session(ctx => {
      // A field of its own: trashing `status`, which #task's checkbox maps
      // onto, settles its task setting only at the second save (TASKS.md).
      const rating = createPropertyDefinition(ctx, 'rating', 'text', false)
      addTagProperty(ctx, 'task', rating.id)
      hideBlockField(ctx, WRITE, rating.id)
      deletePropertyDefinition(ctx, rating.id)
    })
    expect(path).toBe('rebuilt')
    expectSame(kept, rebuilt)
    expect(kept.hidden).toEqual([])
  })

  it('after a value takes children (FD5)', () => {
    const { path, kept, rebuilt } = session(ctx => {
      const value = ctx.db
        .prepare(
          'SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ' +
            'WHERE v.ref_block_id IS NOT NULL LIMIT 1',
        )
        .pluck()
        .get() as string
      createBlock(ctx, 'under a value', null, value, 'a0')
    })
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
  })

  it('after views set, and the field one sorts by goes to the trash (V1)', () => {
    const { kept, rebuilt } = session(ctx => {
      const rating = createPropertyDefinition(ctx, 'rating', 'number', false)
      setBlockView(ctx, PROJECT, { sort: { by: 'field', propertyId: rating.id, desc: true }, groupPropertyId: STATUS, hideDone: true, showFields: null, showPath: false })
      setBlockView(ctx, HOME, { sort: { by: 'field', propertyId: rating.id, desc: false }, groupPropertyId: null, hideDone: false, showFields: null, showPath: false })
      deletePropertyDefinition(ctx, rating.id)
    })
    expectSame(kept, rebuilt)
    // The group and the filter stay; the sort and the view sorted alone go.
    expect(kept.views).toEqual([
      { block_id: PROJECT, sort_by: null, sort_property_id: null, sort_desc: 0, group_property_id: STATUS, hide_done: 1, show_fields: null, show_path: 0 },
    ])
  })

  it('after a list shows fields, and one it shows goes to the trash (:SHOW:)', () => {
    const { kept, rebuilt } = session(ctx => {
      const rating = createPropertyDefinition(ctx, 'rating', 'number', false)
      const tempo = createPropertyDefinition(ctx, 'tempo', 'number', false)
      // Sorted by rating, showing tempo alone: rating's own place hidden.
      setBlockView(ctx, PROJECT, { sort: { by: 'field', propertyId: rating.id, desc: false }, groupPropertyId: null, hideDone: false, showFields: [tempo.id], showPath: false })
      // Showing status and rating, with paths.
      setBlockView(ctx, HOME, { sort: null, groupPropertyId: null, hideDone: false, showFields: [STATUS, rating.id], showPath: true })
      // Hiding the sort's own field, which then goes.
      setBlockView(ctx, PERSON, { sort: { by: 'field', propertyId: rating.id, desc: true }, groupPropertyId: null, hideDone: false, showFields: [], showPath: false })
      deletePropertyDefinition(ctx, rating.id)
    })
    expectSame(kept, rebuilt)
    expect(kept.views).toEqual([
      { block_id: HOME, sort_by: null, sort_property_id: null, sort_desc: 0, group_property_id: null, hide_done: 0, show_fields: JSON.stringify([STATUS]), show_path: 1 },
      { block_id: PROJECT, sort_by: null, sort_property_id: null, sort_desc: 0, group_property_id: null, hide_done: 0, show_fields: expect.stringMatching(/^\["[^"]+"\]$/), show_path: 0 },
    ].sort((a, b) => (a.block_id < b.block_id ? -1 : 1)))
  })

  it('after the definition a tag\'s checkbox maps onto goes to the trash', () => {
    const { kept, rebuilt } = session(ctx => {
      deletePropertyDefinition(ctx, STATUS)
      // The first save names none of the trashed definition's blocks: its
      // options went with the field, though only the definition is in the
      // trash (the index keeps the setting, for undo).
      expect(serializeWorkspace(ctx.db)).not.toMatch(/:TASK_(FIELD|DONE|TODO):/)
    })
    expectSame(kept, rebuilt)
  })

  it('after a tag is deleted, kept, the fields it bound left where they are', () => {
    const { path, kept, rebuilt } = session(ctx => {
      deleteTag(ctx, 'task')
    })
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
    expect(kept.trash.map(t => t.split(' ')[0])).not.toContain(STATUS)
  })

  it('after code blocks: made, given a language, tagged, cloned, copied by a template, and one undone (C3)', () => {
    const { path, kept, rebuilt } = session(
      ctx => {
        setBlockKind(ctx, STEP, 'code')
        updateBlock(ctx, STEP, `def f():\n    return "[[id:${PERSON}][Ana]]"\n\n* not a heading\n#+end_src\n`, null)
        setCodeHeader(ctx, STEP, 'python :results output')
        addTag(ctx, STEP, 'snippet')
        createPlacement(ctx, STEP, HOME, 'zz')
        setBlockKind(ctx, TEMPLATE_ROW, 'code')
        updateBlock(ctx, TEMPLATE_ROW, 'echo one\necho two', null)
        addTag(ctx, PROJECT, 'task')
      },
      ctx => {
        setBlockKind(ctx, DETAIL, 'code')
        updateBlock(ctx, DETAIL, '  x  ', null)
        setCodeHeader(ctx, DETAIL, 'sh')
        setBlockKind(ctx, DETAIL, null)
        setBlockKind(ctx, PERSON, 'code')
      },
    )
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
    expect(kept.blocks.filter(b => b['kind'] === 'code').map(b => b['code_header'])).toContain('python :results output')
    // The template row's copy on the project is a code block too.
    expect(kept.blocks.filter(b => b['kind'] === 'code' && b['content'] === 'echo one\necho two')).toHaveLength(2)
  })

  it('after trails: kept, an end renamed, one turned into text, one with its path replaced (TQ3)', () => {
    const path = { stops: [MENTION, PERSON], hops: [{ kind: 'link' as const, reason: 'mentions' }] }
    const { path: opened, kept, rebuilt } = session(
      ctx => {
        keepTrail(ctx, { from: MENTION, to: PERSON, path })
        const second = keepTrail(ctx, { from: MENTION, to: PERSON, path })
        updateBlock(ctx, PERSON, 'Ana Lima', null)
        setBlockKind(ctx, second.trailId, null)
      },
      ctx => {
        const [trail] = ctx.db.prepare("SELECT id FROM blocks WHERE kind = 'trail'").pluck().all() as string[]
        replaceTrailPath(ctx, {
          trailId: trail!,
          path: { stops: [MENTION, PERSON], hops: [{ kind: 'meaning', reason: 'close in meaning', score: 0.93 }] },
        })
      },
    )
    expect(opened).toBe('kept')
    expectSame(kept, rebuilt)
    expect(kept.trails).toEqual([expect.objectContaining({ from_id: MENTION, to_id: PERSON, to_label: 'Ana Lima' })])
  })

  it('after search nodes: one turned into a code block, one into a quote, one kept', () => {
    // The file writes `:QUERY:` for a search node alone, so a load gives the
    // other two no question; the session keeps theirs for an undo.
    const { path, kept, rebuilt } = session(ctx => {
      for (const id of [STEP, DETAIL, MENTION]) {
        setBlockKind(ctx, id, 'search')
        setSearchQuery(ctx, id, { filter: { kind: 'text', text: 'ana', exact: false } })
      }
      setBlockKind(ctx, STEP, CODE_KIND)
      setBlockKind(ctx, DETAIL, QUOTE_KIND)
    })
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
    expect(kept.queries.map(q => q['block_id'])).toEqual([MENTION])
  })

  it('after clippings from a PDF: made out of page order, one cloned, one turned back, one trashed (MD2)', () => {
    const { path, kept, rebuilt } = session(
      ctx => {
        updateBlock(ctx, PROJECT, '[[file:assets/paper.pdf][paper.pdf]]', null)
        clipPassage(ctx, PROJECT, 'From page three.', '(3 . 0.4213)', 'assets/paper.pdf')
        const first = clipPassage(ctx, PROJECT, 'From page one, with a * star and [[id:' + PERSON + '][Ana]].', '1', 'assets/paper.pdf')
        clipPassage(ctx, PROJECT, 'Lower on page three.', '(3 0.9 . 0.1)', 'assets/paper.pdf')
        createPlacement(ctx, first.block.id, HOME, 'zz')
      },
      ctx => {
        // In content order: page one, page three, lower on page three.
        const quotes = ctx.db.prepare("SELECT id FROM blocks WHERE kind = 'quote' ORDER BY content").pluck().all() as string[]
        setBlockKind(ctx, quotes[0]!, null)
        setBlockNote(ctx, quotes[1]!, 'A remark on it.')
        trashBlock(ctx, quotes[2]!)
      },
    )
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
    const turnedBack = kept.blocks.find(b => String(b['content']).startsWith('From page one'))
    expect(turnedBack).toMatchObject({ kind: null, clip_place: null })
    expect(kept.blocks.find(b => b['content'] === 'From page three.')).toMatchObject({ kind: 'quote', clip_place: '(3 . 0.4213)', note: 'A remark on it.' })
  })

  // Rows on the clipboard (docs/plans/rows-on-the-clipboard.md): what a
  // paste writes is what a load of the saved file builds.
  const copyOf = (ctx: Ctx, blockId: string, parentId: string, mode: 'copy' | 'cut' = 'copy') =>
    JSON.stringify(copyRows(ctx, { rows: [{ placementId: placementOf(ctx, blockId, parentId), blockId }], mode }).payload)

  it('after pastes of copied rows, of Org with tags and fields, and of indented text', () => {
    const { path, kept, rebuilt } = session(ctx => {
      pasteRows(ctx, { target: { kind: 'end', parentId: HOME }, payload: copyOf(ctx, PROJECT, HOME), text: '' })
      pasteRows(ctx, { target: { kind: 'end', parentId: HOME }, payload: copyOf(ctx, WRITE, HOME), text: '' })
      pasteRows(ctx, {
        target: { kind: 'end', parentId: HOME },
        payload: null,
        text: `* TODO Pasted task  :task:\n:PROPERTIES:\n:status: [[id:${TODO}][Todo]]\n:END:\n** under it\n* new [[id:${PERSON}][Ana]] and [[id:ff000000-0000-4000-a000-0000000000ff][Ghost]]  :fresh_tag:\n`,
      })
      pasteRows(ctx, { target: { kind: 'end', parentId: PROJECT }, payload: null, text: '- one\n  - two\n- three' })
    })
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
  })

  it('after a cut pasted elsewhere, Paste as Clones, and a Duplicate', () => {
    const { path, kept, rebuilt } = session(ctx => {
      const payload = copyOf(ctx, STEP, PROJECT, 'cut')
      deleteRendering(ctx, placementOf(ctx, STEP, PROJECT))
      pasteRows(ctx, { target: { kind: 'end', parentId: HOME }, payload, text: '' })
      pasteRows(ctx, { target: { kind: 'end', parentId: PROJECT }, payload: copyOf(ctx, PERSON, HOME), text: '', asClones: true })
      duplicateRows(ctx, { rows: [{ placementId: placementOf(ctx, WRITE, HOME), blockId: WRITE }] })
    })
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
  })

  it('after a paste undone in a second session', () => {
    let receipt: PasteReceipt | null = null
    const { path, kept, rebuilt } = session(
      ctx => {
        receipt = pasteRows(ctx, { target: { kind: 'end', parentId: HOME }, payload: copyOf(ctx, PROJECT, HOME), text: '' }).receipt
      },
      ctx => {
        undoPasteRows(ctx, receipt!)
      },
    )
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
  })
  // EA4 (docs/plans/ea4-trash-from-the-index.md): a trashed block keeps its
  // rows across opens, and the trash file gives a rebuild the same.
  it('after a row with rows under it goes to the trash, opened twice: kept, and listed with its rows', () => {
    const { path, kept, rebuilt } = session(
      ctx => deleteRendering(ctx, placementOf(ctx, STEP, PROJECT)),
      () => {},
    )
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
    expect(kept.listed).toEqual([STEP])
    expect(kept.blocks.map(b => b['id'])).toContain(DETAIL)
    expect(kept.trashFile).toContain(`:ID: ${STEP}`)
    expect(kept.trashFile).toContain(`:ID: ${DETAIL}`)
    expect(kept.file).not.toContain(STEP)
  })

  it('after two neighbours go to the trash, the second first, and one comes back in a later session', () => {
    const { path, kept, rebuilt } = session(
      ctx => {
        trashBlock(ctx, MENTION)
        trashBlock(ctx, PERSON)
      },
      ctx => restoreBlock(ctx, PERSON),
    )
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
    expect(kept.listed).toEqual([MENTION])
    // Back where it was, before the row that went with it.
    const home = kept.children.filter(c => c.startsWith(`${HOME} > `)).map(c => c.split(' > ')[1])
    expect(home.indexOf(PERSON)).toBeLessThan(home.indexOf(MENTION))
  })

  it('after a tagged row, filed in the Library, goes to the trash with a row trashed under it first', () => {
    const { path, kept, rebuilt } = session(
      ctx => addTag(ctx, PROJECT, 'task'),
      ctx => {
        trashBlock(ctx, DETAIL)
        trashBlock(ctx, PROJECT)
      },
    )
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
    // The two entries, and the rows they hold: the step between them, and
    // the template's copy on the project.
    const entries = kept.trash.filter(t => !t.includes(' with ')).map(t => t.split(' ')[0])
    expect(entries.sort()).toEqual([PROJECT, DETAIL].sort())
    expect(kept.trash.find(t => t.startsWith(STEP))).toContain(`with ${PROJECT}`)
    expect(kept.listed).toEqual([PROJECT])
  })

  it('after a tag is deleted: rebuilt once, then kept, the tag in the trash with its colour', () => {
    const { path, kept, rebuilt } = session(
      ctx => deleteTag(ctx, 'task'),
      () => {},
    )
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
    expect(kept.trashFile).toContain(':COLOR: teal')
    // The tag alone: the fields its Fields bind live on (until 2026-10-22
    // the delete took them into the trash).
    expect(kept.listed).toEqual([TASK])
  })

  it('after a field goes to the trash, is kept there across an open, and comes back', () => {
    const { path, kept, rebuilt } = session(
      ctx => trashBlock(ctx, STATUS),
      () => {},
      ctx => restoreBlock(ctx, STATUS),
    )
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
  })

  it('after a field is deleted: rebuilt once, then kept, the definition in the trash with its options', () => {
    const { path, kept, rebuilt } = session(
      ctx => deletePropertyDefinition(ctx, STATUS),
      () => {},
    )
    expect(path).toBe('kept')
    expectSame(kept, rebuilt)
    expect(kept.trashFile).toContain(':TYPE: text')
    expect(kept.trashFile).toContain(`:ID: ${TODO}`)
  })
})
