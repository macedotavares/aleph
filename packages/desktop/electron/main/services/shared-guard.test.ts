// What a shared node takes (docs/plans/shared-node.md, D41): every
// channel `activity-channels.ts` names as a gesture is run against a row of a
// shared node, and against the node itself, and fails when anything of the
// node changed but its text. A gesture channel this file doesn't know fails
// the walk, so a new write path can't slip past the guard: it joins CASES
// with arguments that name a shared row, or EXEMPT with the reason it can't
// reach one.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { SHARED_BLOCK_ID, joinFolder, sharedFile, splitText } from '@aleph/org'
import { FAVORITES_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, SHARED_NODE_STAYS, SHARED_VIEW_ONLY, hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { setSharedRoom } from '../db/shared-rows.js'
import { restoreVersion } from '../history/restore.js'
import { HANDLERS } from '../ipc/registry.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderFolder } from '../org-sync/sync.js'
import { CHANNELS, READ, UPKEEP } from './activity-channels.js'
import { createBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import type { Ctx } from './context.js'
import { createPlacement, movePlacement } from './placement-edits.js'
import { createPropertyDefinition } from './property-definitions.js'
import { SHARED_NOT_YET, asSharing, sharedLockOf, sharedNodeOf } from './shared-guard.js'
import { copyRowsAt, duplicateRows, pasteRows } from './paste-rows.js'
import { moveHomeToShared } from './shared-home.js'
import { fieldRowId } from './tag-fields.js'
import { trashBlock } from './trash.js'

const ZONE = hostTimeZone()
const STAMP = '[2026-09-30 Wed 12:00]'
const TRIP = '019b5a10-0000-7000-8000-00000000a001'
const FERRY = '019b5a10-0000-7000-8000-00000000a002'
const PACK = '019b5a10-0000-7000-8000-00000000a003'
const MAPS = '019b5a10-0000-7000-8000-00000000a004'
const NOTES = '019b5a10-0000-7000-8000-00000000a005'
const LIST = '019b5a10-0000-7000-8000-00000000a006'
const SHARED = [TRIP, FERRY, PACK, MAPS]

const h = (lvl: number, title: string, id: string) => `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`

/** A trip plan under Home with three rows, and two rows of the member's own beside it. */
const SOURCE =
  h(1, 'Root', ROOT_BLOCK_ID) +
  h(2, 'Home', HOME_BLOCK_ID) +
  h(3, 'Trip plan', TRIP) +
  h(4, 'Book the ferry before the Notes go out', FERRY) +
  h(4, 'Pack the maps', PACK) +
  h(5, 'The harbour map', MAPS) +
  h(3, 'Notes', NOTES) +
  h(3, 'Camping list', LIST)

type Args = Record<string, unknown>

/** What a case is aimed at: a block of the shared node, the place it has, and its field. */
interface Target {
  id: string
  placement: string
  parent: string
  field: { id: string; blockId: string; propertyId: string }
  value: string
}

interface Case {
  channel: string
  args: (t: Target) => Args
  /** Left out for the node itself, whose own place is the member's to make, move and pin (D34). */
  rowOnly?: boolean
  /** A gesture D41 names: refused in the toast's words. */
  refused?: boolean
  /**
   * A gesture that travels to the other members from SN2 on: a row made
   * under a shared row, a row of the node sent to the Trash. A member who can
   * edit makes it and the node changes; one who can only view is refused.
   * `row`: aimed at a row of the node alone, and refused at the node itself
   * as `refused` says.
   */
  travels?: true | 'row'
  /** A batch, which passes over a block the guard refuses and says nothing. */
  skips?: boolean
}

let dir: string
let db: Database
let ctx: Ctx
let def: string
/** The member's own row and its place, which a case moves in or names. */
let own: { id: string; placement: string }

const placementOf = (block: string, parent: string): string =>
  db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(block, parent) as string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-shared-guard-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
  loadWorkspace(db, joinFolder(splitText(SOURCE, ZONE)).text, { zone: ZONE })
  def = createPropertyDefinition(ctx, 'Port', 'text', false).id
  for (const id of [TRIP, FERRY]) addPropertyValue(ctx, { id: fieldRowId(id, def), blockId: id, propertyId: def }, 'Harbour', null)
  moveHomeToShared(ctx, TRIP)
  own = { id: NOTES, placement: placementOf(NOTES, HOME_BLOCK_ID) }
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const target = (id: string, parent: string): Target => {
  const field = { id: fieldRowId(id, def), blockId: id, propertyId: def }
  return {
    id,
    parent,
    placement: placementOf(id, parent),
    field,
    value: db.prepare('SELECT id FROM block_property_values WHERE property_id = ?').pluck().get(field.id) as string,
  }
}
const row = (): Target => target(FERRY, TRIP)
const node = (): Target => target(TRIP, HOME_BLOCK_ID)

/** Every row of every table that names a block of the shared node, and the node's file. */
function held(): string[] {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").pluck().all() as string[]
  const out: string[] = []
  for (const table of tables) {
    for (const line of db.prepare(`SELECT * FROM "${table}"`).all()) {
      const text = JSON.stringify(line)
      if (SHARED.some((id) => text.includes(id))) out.push(`${table} ${text}`)
    }
  }
  out.sort()
  out.push(renderFolder(db).files.get(sharedFile(TRIP)) ?? '')
  return out
}

/** The tables that hold what a row is beside its text. */
const RECORD = [
  'placements',
  'private_places',
  'block_tags',
  'block_properties',
  'block_property_values',
  'trash',
  'shared_blocks',
  'shared_nodes',
  'shared_rooms',
  'shared_stays',
  'shared_stays_ended',
  'shared_taken_out',
  'block_names',
  'asset_widths',
]
const beside = (): string[] => held().filter((line) => RECORD.some((table) => line.startsWith(`${table} `)))

/** `run`, rolled back: what it threw, and whether anything of the shared node changed. */
function attempt(run: () => unknown): { error: string | null; changed: string[] } {
  const before = held()
  db.exec('SAVEPOINT attempt')
  let error: string | null = null
  try {
    run()
  } catch (e) {
    error = e instanceof Error ? e.message : String(e)
  }
  const after = held()
  db.exec('ROLLBACK TO attempt; RELEASE attempt')
  const was = new Set(before)
  const is = new Set(after)
  return {
    error,
    changed: [...before.filter((line) => !is.has(line)).map((line) => `- ${line}`), ...after.filter((line) => !was.has(line)).map((line) => `+ ${line}`)],
  }
}

/** Whether `error` is the guard's refusal: the toast's words, behind the error's kind. */
const toasted = (error: string | null): boolean => error?.endsWith(SHARED_NOT_YET) === true || error?.endsWith(SHARED_NODE_STAYS) === true

const AT = 1_800_000_000_000

/** An outline edit of one op. */
const edit = (op: Args): Args => ({ edit: { ops: [op] } })

const CASES: Case[] = [
  // Rows made, placed, moved and taken away.
  { channel: 'create_block', args: (t) => ({ content: 'Call the harbour office', blockType: null, parentId: t.id, position: 'a0' }), travels: true },
  {
    channel: 'create_placement',
    args: (t) => ({ blockId: t.id, parentId: LIST, position: 'a0', isReference: false, placementId: 'p-made' }),
    rowOnly: true,
    refused: true,
  },
  { channel: 'create_placement', args: (t) => ({ blockId: own.id, parentId: t.id, position: 'a0', isReference: false, placementId: 'p-made' }), refused: true },
  { channel: 'place_on_day', args: (t) => ({ blockId: t.id, year: 2026, month: 12, day: 1 }), rowOnly: true, refused: true },
  // A row moved out of the node leaves it for everyone, and a row of the member's own moved in joins it.
  { channel: 'move_placement', args: (t) => ({ placementId: t.placement, newParentId: LIST, newPosition: 'a0' }), rowOnly: true, travels: true },
  { channel: 'move_placement', args: (t) => ({ placementId: own.placement, newParentId: t.id, newPosition: 'a0' }), travels: true },
  { channel: 'remove_placement', args: (t) => ({ placementId: t.placement }), refused: true },
  // A delete sends a row of the node to the Trash; the node's own last place stays.
  { channel: 'delete_rendering', args: (t) => ({ placementId: t.placement }), refused: true, travels: 'row' },
  { channel: 'delete_renderings', args: (t) => ({ placementIds: [t.placement] }), travels: 'row', skips: true },
  { channel: 'convert_to_clone', args: (t) => ({ containerPlacementId: t.placement, referencedBlockId: own.id, asReference: false }), refused: true },
  { channel: 'reify_placement_to_wrapper', args: (t) => ({ placementId: t.placement }), refused: true },
  { channel: 'pin_block', args: (t) => ({ blockId: t.id }), rowOnly: true, refused: true },
  { channel: 'unpin_block', args: (t) => ({ blockId: t.id }) },
  { channel: 'dissolve_library_node', args: (t) => ({ blockId: t.id }), refused: true },
  // A paste makes rows in the node, and they travel (#2393). The ferry carries a field, so its copy wouldn't.
  {
    channel: 'paste_rows',
    args: (t) => ({ request: { target: { kind: 'end', parentId: t.id }, payload: null, text: 'Call the harbour office' } }),
    travels: true,
  },
  {
    channel: 'paste_rows',
    args: (t) => ({ request: { target: { kind: 'after', placementId: t.placement }, payload: null, text: 'Call the harbour office' } }),
    rowOnly: true,
    travels: true,
  },
  { channel: 'duplicate_rows', args: (t) => ({ request: { rows: [{ placementId: t.placement, blockId: t.id }] } }), rowOnly: true, refused: true },
  { channel: 'clip_passage', args: (t) => ({ hostId: t.id, passage: 'The ferry leaves at nine', place: 'p1', path: 'timetable.pdf' }) },
  {
    channel: 'apply_outline_edit',
    args: (t) =>
      edit({ kind: 'move', placementId: t.placement, blockId: t.id, from: { parentId: t.parent, position: 'a0' }, to: { parentId: LIST, position: 'a0' } }),
    rowOnly: true,
    travels: true,
  },
  {
    channel: 'apply_outline_edit',
    args: (t) =>
      edit({
        kind: 'create',
        blockId: '019b5a10-0000-7000-8000-00000000b001',
        placementId: 'p-made',
        parentId: t.id,
        position: 'a0',
        content: 'Call the harbour office',
        at: AT,
        task: null,
      }),
    travels: true,
  },
  {
    channel: 'apply_outline_edit',
    args: (t) => edit({ kind: 'trash', blockId: t.id, placementId: t.placement, parentId: t.parent }),
    refused: true,
    travels: 'row',
  },
  { channel: 'apply_outline_edit', args: (t) => edit({ kind: 'task', blockId: t.id, before: null, after: 'todo', at: AT }), refused: true },
  { channel: 'apply_outline_edit', args: (t) => edit({ kind: 'note', blockId: t.id, note: 'By the east gate', before: '', at: AT }), refused: true },
  {
    channel: 'apply_outline_edit',
    args: (t) =>
      edit({
        kind: 'reify',
        placementId: t.placement,
        canonicalId: t.id,
        wrapperId: '019b5a10-0000-7000-8000-00000000b002',
        content: 'x',
        at: AT,
        wasReference: false,
      }),
    refused: true,
  },
  {
    channel: 'apply_outline_edit',
    args: (t) => edit({ kind: 'copy', parentId: t.parent, sources: [{ placementId: t.placement, blockId: t.id }], made: [], at: AT }),
    rowOnly: true,
  },
  // The Trash.
  { channel: 'trash_block', args: (t) => ({ blockId: t.id }), refused: true, travels: 'row' },
  // A batch passes over the block the guard refuses and leaves it as it was: the node itself, and any row for a member who views.
  { channel: 'trash_blocks', args: (t) => ({ blockIds: [t.id] }), travels: 'row', skips: true },
  { channel: 'restore_block', args: (t) => ({ blockId: t.id }) },
  { channel: 'restore_blocks', args: (t) => ({ blockIds: [t.id] }) },
  { channel: 'restore_from_trash', args: (t) => ({ blockId: t.id }) },
  // The undo of a restore sends the row to the Trash again, and the undo of a row made takes it away: each leaves the node.
  { channel: 'unrestore_from_trash', args: (t) => ({ blockId: t.id, relinked: null, from: null }), travels: 'row' },
  { channel: 'take_away_made', args: (t) => ({ blockId: t.id }), refused: true, travels: 'row' },
  { channel: 'restore_template_declines', args: (t) => ({ blockId: t.id, sources: [own.id] }), refused: true },
  {
    channel: 'restore_removed_row',
    args: (t) => ({
      row: {
        block: { id: '019b5a10-0000-7000-8000-00000000b003', content: 'Call the harbour office', type: null, createdAt: AT, updatedAt: AT },
        placement: { id: 'p-made', blockId: '019b5a10-0000-7000-8000-00000000b003', parentId: t.id, position: 'a0', createdAt: AT, isReference: false },
        tags: [],
      },
    }),
    travels: true,
  },
  { channel: 'delete_for_good', args: (t) => ({ ids: [t.id] }) },
  { channel: 'empty_trash', args: () => ({}) },
  // A note, a task, a kind, names, looks.
  { channel: 'set_block_note', args: (t) => ({ id: t.id, note: 'By the east gate' }), refused: true },
  { channel: 'set_task_state', args: (t) => ({ id: t.id, state: 'todo' }), refused: true },
  { channel: 'set_block_kind', args: (t) => ({ blockId: t.id, kind: 'search' }), refused: true },
  { channel: 'set_code_header', args: (t) => ({ blockId: t.id, header: 'ts' }), refused: true },
  { channel: 'set_search_query', args: (t) => ({ blockId: t.id, query: { filter: null } }), refused: true },
  { channel: 'set_block_view', args: (t) => ({ blockId: t.id, view: null }), refused: true },
  { channel: 'set_other_names', args: (t) => ({ id: t.id, names: ['The crossing'], renamed: [] }), refused: true },
  { channel: 'make_main_name', args: (t) => ({ id: t.id, name: 'The crossing' }), refused: true },
  { channel: 'restore_names', args: (t) => ({ id: t.id, content: 'The crossing', names: [] }), refused: true },
  { channel: 'keep_device_text', args: (t) => ({ id: t.id, text: 'Book the late ferry' }), refused: true },
  { channel: 'set_node_icon', args: (t) => ({ id: t.id, icon: 'star' }), refused: true },
  { channel: 'set_node_cover', args: (t) => ({ id: t.id, path: 'assets/harbour.png' }), refused: true },
  { channel: 'set_cover_position', args: (t) => ({ id: t.id, path: 'assets/harbour.png', y: 20 }), refused: true },
  { channel: 'set_asset_width', args: (t) => ({ blockId: t.id, path: 'assets/harbour.png', width: 320 }), refused: true },
  { channel: 'set_place_quiet', args: (t) => ({ id: t.id, quiet: true }), refused: true },
  { channel: 'set_row_building', args: (t) => ({ blockId: t.id, on: false, text: null }), refused: true },
  // Tags.
  { channel: 'add_tag', args: (t) => ({ blockId: t.id, tag: 'errand' }), refused: true },
  // A tag on a shared row is this person's own until step 1c: it comes off in their index and files alone, by its
  // name (backlog #2428), so these change nothing of a row that carries none. One that does: 'takes a local tag off'.
  { channel: 'remove_tag', args: (t) => ({ blockId: t.id, tag: 'errand' }) },
  { channel: 'add_tag_to_blocks', args: (t) => ({ tag: 'errand', blockIds: [t.id] }), refused: true },
  { channel: 'remove_tag_from_blocks', args: (t) => ({ tag: 'errand', blockIds: [t.id] }) },
  { channel: 'clear_template_marks', args: (t) => ({ blockIds: [t.id] }) },
  // Properties.
  { channel: 'add_property_value', args: (t) => ({ field: t.field, value: 'East quay', refBlockId: null }), refused: true },
  { channel: 'rebind_property_value_ref', args: (t) => ({ valueId: t.value, newRefBlockId: own.id, label: 'Notes' }), refused: true },
  { channel: 'set_date_property_value', args: (t) => ({ valueId: t.value, value: '2026-12-01' }), refused: true },
  { channel: 'remove_property_value', args: (t) => ({ valueId: t.value }), refused: true },
  { channel: 'take_values_back', args: (t) => ({ valueIds: [t.value] }), refused: true },
  { channel: 'restore_removed_value', args: (t) => ({ field: t.field, value: 'East quay', refBlockId: null, trashed: own.id }), refused: true },
  { channel: 'hide_block_field', args: (t) => ({ blockId: t.id, propertyId: def }), refused: true },
  { channel: 'show_block_field', args: (t) => ({ blockId: t.id, propertyId: def }), refused: true },
  {
    channel: 'unhide_block_field',
    args: (t) => ({ receipt: { blockId: t.id, propertyId: def, key: null, row: null, values: [], hidden: true, trashed: [] } }),
    refused: true,
  },
  { channel: 'reorder_property_values', args: (t) => ({ propertyId: t.field.id, valueIds: [t.value] }), refused: true },
  { channel: 'set_field_on_blocks', args: (t) => ({ request: { propertyId: def, blockIds: [t.id], value: 'East quay', refBlockId: null } }), refused: true },
  {
    channel: 'undo_set_field_on_blocks',
    args: (t) => ({ receipt: { propertyId: def, rows: [{ blockId: t.id, valueId: t.value, row: null, values: [], trashed: [] }] } }),
    refused: true,
  },
  { channel: 'bind_typed_field_row', args: (t) => ({ blockId: t.id, defId: def }), refused: true },
  // A connection's step, undone or redone as its ops.
  { channel: 'apply_connection_ops', args: (t) => ({ ops: [{ op: 'note', id: t.id, note: 'By the east gate' }], app: null }), refused: true },
  { channel: 'apply_connection_ops', args: (t) => ({ ops: [{ op: 'tag', id: t.id, tag: 'errand' }], app: 'An app' }), refused: true },
  { channel: 'apply_connection_ops', args: (t) => ({ ops: [{ op: 'add', parent: t.id, text: 'Call the harbour office' }], app: 'An app' }), travels: true },
  { channel: 'apply_connection_ops', args: (t) => ({ ops: [{ op: 'field', id: t.id, field: 'Port', value: 'East quay' }], app: 'An app' }), refused: true },
  // A past version put back: the session of this file keeps no History, so the service is asked below.
  { channel: 'history_restore', args: (t) => ({ scope: 'x', blockId: t.id }) },
]

/** The gesture channels no case is aimed at, each with why a shared row is out of its reach. */
const EXEMPT: Record<string, string> = {
  // Text: the one change a shared node takes, held by the cases of its own below.
  update_block: 'text',
  link_unlinked_mention: 'text: a name in the row becomes a link',
  restore_labels: 'text: the labels of links, put back as an undo holds them',
  // A tag, a property or a setting of the whole workspace, which names no row: it goes on as it did,
  // and where it reaches a shared row that carries the tag or the property, the change stays on this
  // computer, as the tag and the property themselves do until they travel (SN3).
  rename_tag: 'a tag, across the workspace',
  delete_tag: 'a tag, across the workspace',
  put_tag_back_on_blocks: 'the undo of delete_tag, which took the tag’s name off the row (./shared-tag-setup.test.ts)',
  replace_tag: 'a tag, across the workspace',
  rebind_values_bare: 'the undo and redo of replace_tag, which moved a value on the row bare (../sharing/local-tag-effects.test.ts)',
  set_tag_color: 'a tag’s setting',
  set_clippings_tag: 'a tag’s setting',
  set_own_tag_role: 'a tag’s setting',
  set_tag_child_tag: 'a tag’s setting',
  set_tag_text_by: 'a tag’s setting',
  set_tag_extends: 'a tag’s setting',
  set_tag_task: 'a tag’s setting',
  undo_tag_task: 'a tag’s setting',
  remove_schema_property: 'a tag’s properties',
  add_tag_property: 'a tag’s properties',
  remove_tag_property: 'a tag’s properties',
  update_tag_property_required: 'a tag’s properties',
  reorder_tag_properties: 'a tag’s properties',
  add_tag_slot_row: 'a row of a tag’s own page',
  create_property_definition: 'a property, across the workspace',
  update_property_definition: 'a property, across the workspace',
  set_tag_field_setting: 'a property, across the workspace',
  fill_field_default: 'a property, across the workspace',
  delete_property_definition: 'a property, across the workspace',
  promote_adhoc_key: 'a property, across the workspace',
  unpromote_adhoc_key: 'a property, across the workspace',
  create_source_search: 'a row of a property’s own page',
  create_field_formula: 'a row of a property’s own page',
  // Rows of the member's own, made outside any shared node.
  create_link_target: 'makes a node of the member’s own in the Library',
  file_capture: 'makes a row of the member’s own on today’s page',
  keep_trail: 'makes a trail of the member’s own on today’s page',
  replace_trail_path: 'rewrites a trail of the member’s own',
  // The undo or redo of a gesture the guard refused: no receipt of one exists for a shared row.
  restore_template_marks: 'a receipt of clear_template_marks',
  unbind_typed_field_row: 'a receipt of bind_typed_field_row',
  restore_task_fields: 'a receipt of a tick',
  undo_repeat: 'a receipt of a tick',
  undissolve_library_node: 'a receipt of dissolve_library_node',
  undo_paste_rows: 'a receipt of paste_rows',
  redo_paste_rows: 'a receipt of paste_rows',
  history_undo_restore: 'a receipt of history_restore',
  history_redo_restore: 'a receipt of history_restore',
}

const gestures = (): string[] =>
  Object.entries(CHANNELS)
    .filter(([, use]) => use !== READ && use !== UPKEEP)
    .map(([channel]) => channel)

describe('the fixture', () => {
  it('shares the trip plan and its three rows, each taking text alone', () => {
    for (const id of SHARED) {
      expect(sharedNodeOf(db, id)).toBe(TRIP)
      expect(sharedLockOf(db, id)).toBe('text')
    }
    for (const id of [NOTES, LIST, HOME_BLOCK_ID]) expect(sharedLockOf(db, id)).toBeNull()
    db.prepare("UPDATE shared_nodes SET role = 'view' WHERE node_id = ?").run(TRIP)
    expect(sharedLockOf(db, FERRY)).toBe('none')
  })
})

describe('every gesture against a shared node', () => {
  it('is a case here or exempt with its reason, and each case names a channel the registry answers', () => {
    const known = new Set([...CASES.map((c) => c.channel), ...Object.keys(EXEMPT)])
    expect(gestures().filter((channel) => !known.has(channel))).toEqual([])
    expect([...known].filter((channel) => !gestures().includes(channel))).toEqual([])
    expect(CASES.filter((c) => HANDLERS[c.channel] === undefined).map((c) => c.channel)).toEqual([])
    expect(CASES.filter((c) => c.channel in EXEMPT).map((c) => c.channel)).toEqual([])
  })

  it.each([
    ['a row of the node', false],
    ['the node itself', true],
  ])('changes nothing of the node but what travels, aimed at %s', (_name, atNode) => {
    const leaks: string[] = []
    const unrefused: string[] = []
    const stopped: string[] = []
    for (const c of CASES) {
      if (atNode && c.rowOnly === true) continue
      const args = c.args(atNode ? node() : row())
      const { error, changed } = attempt(() => HANDLERS[c.channel]?.(ctx, args))
      const label = `${c.channel} ${JSON.stringify(args)}`
      if (c.travels === true || (c.travels === 'row' && !atNode)) {
        if (error !== null || changed.length === 0) stopped.push(`${label}: ${error ?? 'changed nothing'}`)
        continue
      }
      if (changed.length > 0) leaks.push(`${label}\n    ${changed.join('\n    ')}`)
      if (c.refused === true && !toasted(error)) unrefused.push(`${label}: ${error ?? 'went through'}`)
    }
    expect(leaks, 'gestures that changed the shared node').toEqual([])
    expect(unrefused, 'gestures refused in other words than the toast’s, or not at all').toEqual([])
    expect(stopped, 'gestures that travel and were stopped, or changed nothing').toEqual([])
  })

  it.each([
    ['a row of the node', false],
    ['the node itself', true],
  ])('changes nothing of the node for a member who can only view, aimed at %s', (_name, atNode) => {
    db.prepare("INSERT INTO shared_nodes (node_id, role, state) VALUES (?, 'view', 'open') ON CONFLICT(node_id) DO UPDATE SET role = 'view'").run(TRIP)
    const leaks: string[] = []
    const unrefused: string[] = []
    for (const c of CASES) {
      if (atNode && c.rowOnly === true) continue
      const args = c.args(atNode ? node() : row())
      const { error, changed } = attempt(() => HANDLERS[c.channel]?.(ctx, args))
      const label = `${c.channel} ${JSON.stringify(args)}`
      if (changed.length > 0) leaks.push(`${label}\n    ${changed.join('\n    ')}`)
      const said = error?.endsWith(SHARED_VIEW_ONLY) === true || toasted(error)
      if ((c.refused === true || c.travels !== undefined) && c.skips !== true && !said) unrefused.push(`${label}: ${error ?? 'went through'}`)
    }
    expect(leaks, 'gestures that changed the shared node').toEqual([])
    expect(unrefused, 'gestures refused in other words than a toast’s, or not at all').toEqual([])
  })

  it('refuses a row moved in that carries a field or has a second place, and a move for a member who can only view', () => {
    const into = (placement: string): void => {
      movePlacement(ctx, placement, TRIP, 'a0')
    }
    // The camping list has a second place: moved in, the other would be a link no other member holds.
    createPlacement(ctx, LIST, NOTES, 'a0')
    expect(() => {
      into(placementOf(LIST, HOME_BLOCK_ID))
    }).toThrow(SHARED_NOT_YET)
    // The Notes hold a row with a field, which wouldn't travel.
    const tide = createBlock(ctx, 'Ask about the tide', null, NOTES, 'a1').block.id
    addPropertyValue(ctx, { id: fieldRowId(tide, def), blockId: tide, propertyId: def }, 'Harbour', null)
    expect(() => {
      into(own.placement)
    }).toThrow(SHARED_NOT_YET)
    expect(db.prepare('SELECT COUNT(*) FROM shared_blocks').pluck().get()).toBe(SHARED.length + 2)
    // A row of the node moves inside it for a member who can edit, and not at all for one who can only view.
    movePlacement(ctx, placementOf(MAPS, PACK), FERRY, 'a0')
    expect(sharedNodeOf(db, MAPS)).toBe(TRIP)
    db.prepare("INSERT INTO shared_nodes (node_id, role, state) VALUES (?, 'view', 'open') ON CONFLICT(node_id) DO UPDATE SET role = 'view'").run(TRIP)
    expect(() => {
      movePlacement(ctx, placementOf(MAPS, FERRY), PACK, 'a0')
    }).toThrow(SHARED_VIEW_ONLY)
  })

  it.each(['edit', 'view'] as const)('takes a local tag off a shared row by its name alone, for a member who can %s', (role) => {
    /** A line that isn't the tag itself: its row in `block_tags`, and the count of its rows the index keeps. */
    const notTags = (line: string): boolean => !line.startsWith('block_tags ') && !line.startsWith('count_changes ')
    db.prepare("INSERT INTO shared_nodes (node_id, role, state) VALUES (?, ?, 'open') ON CONFLICT(node_id) DO UPDATE SET role = excluded.role").run(TRIP, role)
    for (const [channel, args] of [
      ['remove_tag', { blockId: FERRY, tag: 'errand' }],
      ['remove_tag_from_blocks', { tag: 'errand', blockIds: [FERRY] }],
    ] as const) {
      // Her tag, as a load of her file puts one she typed in another editor there.
      db.prepare('INSERT INTO block_tags (block_id, tag, created_at) VALUES (?, ?, ?)').run(FERRY, 'errand', AT)
      const before = held().filter(notTags)
      HANDLERS[channel]?.(ctx, args)
      expect(db.prepare('SELECT tag FROM block_tags WHERE block_id = ?').pluck().all(FERRY)).toEqual([])
      // Nothing else of the node changed but the tag on the row's heading in her file.
      const after = held().filter(notTags)
      expect(after.slice(0, -1)).toEqual(before.slice(0, -1))
      expect(after.at(-1)).toBe(before.at(-1)?.replace(/ +:errand:/, ''))
    }
  })

  it('refuses a past version put back on a shared row', () => {
    expect(() => restoreVersion(ctx, db, FERRY)).toThrow(SHARED_NOT_YET)
    expect(() => restoreVersion(ctx, db, TRIP)).toThrow(SHARED_NOT_YET)
  })

  it('lets the sharing service write what a gesture can’t', () => {
    asSharing(db, () => {
      trashBlock(ctx, FERRY)
    })
    expect(db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(FERRY)).toBeDefined()
    expect(() => {
      trashBlock(ctx, TRIP)
    }).toThrow(SHARED_NODE_STAYS)
  })
})

describe('the text of a shared row', () => {
  /** The lines of the node's file that changed. */
  const fileLines = (run: () => void): { gone: string[]; came: string[]; beside: boolean; elsewhere: string[] } => {
    const before = renderFolder(db).files
    const recorded = beside()
    run()
    const after = renderFolder(db).files
    const stamp = (line: string) => !line.startsWith(':UPDATED:')
    const lines = (files: ReadonlyMap<string, string>, path: string): string[] => (files.get(path) ?? '').split('\n').filter(stamp)
    const was = lines(before, sharedFile(TRIP))
    const is = lines(after, sharedFile(TRIP))
    return {
      gone: was.filter((line) => !is.includes(line)),
      came: is.filter((line) => !was.includes(line)),
      beside: JSON.stringify(beside()) !== JSON.stringify(recorded),
      // The lines the member's own files gained.
      elsewhere: [...after.keys()]
        .filter((path) => path !== sharedFile(TRIP))
        .flatMap((path) => lines(after, path).filter((line) => !lines(before, path).includes(line))),
    }
  }

  it('changes through update_block, and its heading alone changes in the node’s file', () => {
    expect(fileLines(() => HANDLERS['update_block']?.(ctx, { id: FERRY, content: 'Book the early ferry', blockType: null }))).toEqual({
      gone: ['* Book the ferry before the Notes go out'],
      came: ['* Book the early ferry'],
      beside: false,
      elsewhere: [],
    })
  })

  it('changes through a row’s gesture', () => {
    const op = { kind: 'text', blockId: PACK, content: 'Pack the maps and the stove', before: 'Pack the maps', at: AT }
    expect(fileLines(() => HANDLERS['apply_outline_edit']?.(ctx, edit(op)))).toEqual({
      gone: ['* Pack the maps'],
      came: ['* Pack the maps and the stove'],
      beside: false,
      elsewhere: [],
    })
  })

  it('takes a link to a node of the member’s own', () => {
    expect(fileLines(() => HANDLERS['link_unlinked_mention']?.(ctx, { sourceBlockId: FERRY, targetBlockId: NOTES }))).toEqual({
      gone: ['* Book the ferry before the Notes go out'],
      came: [`* Book the ferry before the [[id:${NOTES}][Notes]] go out`],
      beside: false,
      elsewhere: [],
    })
  })

  it('changes the node’s own name', () => {
    // Its link line in the member's own file follows the name, as any link's label does.
    expect(fileLines(() => HANDLERS['update_block']?.(ctx, { id: TRIP, content: 'Island trip', blockType: null }))).toEqual({
      gone: ['#+title: Trip plan'],
      came: ['#+title: Island trip'],
      beside: false,
      elsewhere: [`* [[id:${TRIP}][Island trip]]`],
    })
  })

  it('takes a text whatever content kind it holds, and is refused for a member who can view', () => {
    // A link in the text changes the content kind the index derives from it: a change to text all the same (#2457).
    const linked = `Book the ferry before the [[id:${NOTES}][Notes]] go out`
    expect(attempt(() => HANDLERS['update_block']?.(ctx, { id: FERRY, content: linked, blockType: null })).error).toBeNull()
    HANDLERS['update_block']?.(ctx, { id: FERRY, content: linked, blockType: null })
    expect(db.prepare('SELECT type, kind FROM blocks WHERE id = ?').get(FERRY)).toEqual({ type: 'link', kind: null })
    expect(attempt(() => HANDLERS['update_block']?.(ctx, { id: FERRY, content: 'Book the early ferry', blockType: null })).error).toBeNull()
    db.prepare("UPDATE shared_nodes SET role = 'view' WHERE node_id = ?").run(TRIP)
    const viewed = attempt(() => HANDLERS['update_block']?.(ctx, { id: FERRY, content: 'Book the early ferry', blockType: null }))
    expect([viewed.error?.endsWith(SHARED_VIEW_ONLY), viewed.changed]).toEqual([true, []])
  })
})

describe('the node’s own place in the member’s outline (D34)', () => {
  const places = (): string[] => db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY parent_id').pluck().all(TRIP) as string[]

  it('moves as any row does', () => {
    HANDLERS['move_placement']?.(ctx, { placementId: placementOf(TRIP, HOME_BLOCK_ID), newParentId: NOTES, newPosition: 'a0' })
    expect(places()).toContain(NOTES)
    expect(places()).not.toContain(HOME_BLOCK_ID)
    expect(sharedNodeOf(db, FERRY)).toBe(TRIP)
  })

  it('is made a second time, pinned, and taken away while one stays', () => {
    HANDLERS['create_placement']?.(ctx, { blockId: TRIP, parentId: NOTES, position: 'a0', isReference: false, placementId: 'p-second' })
    HANDLERS['pin_block']?.(ctx, { blockId: TRIP })
    expect(places()).toEqual(expect.arrayContaining([HOME_BLOCK_ID, NOTES, FAVORITES_BLOCK_ID]))
    HANDLERS['unpin_block']?.(ctx, { blockId: TRIP })
    HANDLERS['remove_placement']?.(ctx, { placementId: 'p-second' })
    expect(places().filter((parent) => parent !== LIBRARY_BLOCK_ID)).toHaveLength(2)
    expect(places()).toContain(HOME_BLOCK_ID)
  })

  /** The node as `owner` shared it: with this person where `theirs`, by this person otherwise. */
  const roomOf = (owner: string, theirs: boolean): void => {
    setSharedRoom(db, TRIP, { room: 'trip-room', relay: 'wss://relay.example', openedAt: '2026-10-01T09:00:00.000Z', owner, theirs, stay: theirs ? 1 : 0 })
  }
  /** The node as Bea shared it with this person, who may edit it or only view it. */
  const fromBea = (role: 'edit' | 'view'): void => {
    roomOf('bea-key', true)
    db.prepare("INSERT INTO shared_nodes (node_id, role, state) VALUES (?, ?, 'open') ON CONFLICT(node_id) DO UPDATE SET role = excluded.role").run(TRIP, role)
  }
  const trashEdit = (placement: string): Args => edit({ kind: 'trash', blockId: TRIP, placementId: placement, parentId: HOME_BLOCK_ID })
  /** The places of the node's rows, which a place of the node taken away leaves alone. */
  const rowPlaces = (): unknown[] =>
    db.prepare('SELECT block_id, parent_id, position FROM placements WHERE block_id IN (?, ?, ?) ORDER BY block_id').all(FERRY, PACK, MAPS)
  /** Whether the node is whole and at home: its rows where they were, under the Shared node, and nothing of it in the Trash. */
  const expectAtHome = (rows: unknown[]): void => {
    expect(rowPlaces()).toEqual(rows)
    expect(places()).toContain(SHARED_BLOCK_ID)
    expect(sharedNodeOf(db, FERRY)).toBe(TRIP)
    expect(db.prepare('SELECT COUNT(*) FROM trash').pluck().get()).toBe(0)
  }
  const sorted = (): string[] => [...places()].sort()
  /** A Delete of the node's last place: the outline holds it nowhere after. */
  const taken = { kind: 'detached', isReference: false, unpinned: null, outOfOutline: true }

  // Backlog #2229: the delete of a shared node did nothing and said nothing. Until a node's sharing can be stopped (SN4 step 3),
  // the delete is refused in words of its own, by whichever gesture.
  it('keeps its owner’s last place, and says that a shared node can’t be deleted yet', () => {
    roomOf('ana-key', false)
    const last = placementOf(TRIP, HOME_BLOCK_ID)
    const gestures: Array<[string, Args]> = [
      ['delete_rendering', { placementId: last }],
      ['remove_placement', { placementId: last }],
      ['trash_block', { blockId: TRIP }],
      ['apply_outline_edit', trashEdit(last)],
    ]
    for (const [channel, args] of gestures) {
      const { error, changed } = attempt(() => HANDLERS[channel]?.(ctx, args))
      expect([channel, error?.endsWith(SHARED_NODE_STAYS), changed]).toEqual([channel, true, []])
    }
    expect(places()).toContain(HOME_BLOCK_ID)
  })

  // Backlog #2251: the node itself is never a member's to delete (docs/plans/network.md, rule 20).
  it.each(['edit', 'view'] as const)('is never sent to the Trash by a member who can %s', (role) => {
    fromBea(role)
    const trashed = attempt(() => HANDLERS['trash_block']?.(ctx, { blockId: TRIP }))
    expect([trashed.error?.endsWith(SHARED_NODE_STAYS), trashed.changed]).toEqual([true, []])
  })

  // Decision 13 of 1b.2 (docs/plans/network-1-people.md): the outline's `trash`, which the MCP and the API reach, takes a member's
  // last place away as Delete does in the window, and its `restore`, which is its undo, makes the same place again.
  it.each(['edit', 'view'] as const)('loses its last place to the outline’s trash by a member who can %s, and its restore makes it again', (role) => {
    fromBea(role)
    HANDLERS['pin_block']?.(ctx, { blockId: TRIP })
    const rows = rowPlaces()
    const placeOf = (id: string): unknown => db.prepare('SELECT id, block_id, parent_id, position FROM placements WHERE id = ?').get(id)
    const last = placementOf(TRIP, HOME_BLOCK_ID)
    const was = placeOf(last) as { position: string }
    HANDLERS['apply_outline_edit']?.(ctx, trashEdit(last))
    expect(sorted()).toEqual([FAVORITES_BLOCK_ID, SHARED_BLOCK_ID].sort())
    expectAtHome(rows)
    HANDLERS['apply_outline_edit']?.(ctx, edit({ kind: 'restore', blockId: TRIP, placementId: last, parentId: HOME_BLOCK_ID, position: was.position }))
    expect(placeOf(last)).toEqual(was)
    expect(sorted()).toEqual([FAVORITES_BLOCK_ID, HOME_BLOCK_ID, SHARED_BLOCK_ID].sort())
    expectAtHome(rows)
  })

  // Any other node a `trash` would only detach stays, and the edit is refused: the window took its row away as trashed.
  it('keeps a place the outline’s trash would only take away, of a row of the person’s own', () => {
    fromBea('edit')
    HANDLERS['create_placement']?.(ctx, { blockId: NOTES, parentId: LIST, position: 'a0', isReference: false, placementId: 'p-notes' })
    const count = (): number => db.prepare('SELECT COUNT(*) FROM placements').pluck().get() as number
    const before = count()
    const { error } = attempt(() =>
      HANDLERS['apply_outline_edit']?.(ctx, edit({ kind: 'trash', blockId: NOTES, placementId: placementOf(NOTES, HOME_BLOCK_ID), parentId: HOME_BLOCK_ID })),
    )
    expect(error?.includes('The row is held elsewhere, and stays')).toBe(true)
    expect(count()).toBe(before)
  })

  // A node marked ended is someone else's still, while its copy is made (docs/plans/kept-copy.md, step 3, change 8): the
  // outline's trash is refused nothing, and changes nothing, since the guard keeps every place and row for the copy.
  it('changes nothing of a node marked ended at the outline’s trash, and refuses nothing', () => {
    fromBea('edit')
    HANDLERS['create_placement']?.(ctx, { blockId: TRIP, parentId: LIST, position: 'a1', isReference: false, placementId: 'p-trip' })
    db.prepare("UPDATE shared_nodes SET state = 'ended', role = 'view' WHERE node_id = ?").run(TRIP)
    const [was, rows] = [sorted(), rowPlaces()]
    const { error } = attempt(() => HANDLERS['apply_outline_edit']?.(ctx, trashEdit(placementOf(TRIP, HOME_BLOCK_ID))))
    expect(error).toBeNull()
    expect(sorted()).toEqual(was)
    expect(rowPlaces()).toEqual(rows)
  })

  it.each([
    ['edit', 'delete_rendering'],
    ['edit', 'remove_placement'],
    ['view', 'delete_rendering'],
    ['view', 'remove_placement'],
  ] as const)('loses its last place to a member who can %s, by %s, and keeps its rows, its home and its pin', (role, channel) => {
    fromBea(role)
    HANDLERS['pin_block']?.(ctx, { blockId: TRIP })
    const rows = rowPlaces()
    const answer = HANDLERS[channel]?.(ctx, { placementId: placementOf(TRIP, HOME_BLOCK_ID) })
    // A Delete says what it did; a place removed says nothing.
    expect(answer).toEqual(channel === 'delete_rendering' ? taken : undefined)
    // In no place of the outline, with its pin, and filed nowhere.
    expect(sorted()).toEqual([FAVORITES_BLOCK_ID, SHARED_BLOCK_ID].sort())
    expectAtHome(rows)
  })

  it.each(['edit', 'view'] as const)('says nothing of leaving the outline where a member who can %s takes one of two places', (role) => {
    fromBea(role)
    HANDLERS['create_placement']?.(ctx, { blockId: TRIP, parentId: NOTES, position: 'a0', isReference: false, placementId: 'p-second' })
    expect(HANDLERS['delete_rendering']?.(ctx, { placementId: placementOf(TRIP, HOME_BLOCK_ID) })).toEqual({
      kind: 'detached',
      isReference: false,
      unpinned: null,
    })
    expect(HANDLERS['delete_rendering']?.(ctx, { placementId: 'p-second' })).toEqual(taken)
  })

  it('says nothing of leaving the outline where a pin is deleted from a node never placed', () => {
    fromBea('edit')
    HANDLERS['delete_rendering']?.(ctx, { placementId: placementOf(TRIP, HOME_BLOCK_ID) })
    HANDLERS['pin_block']?.(ctx, { blockId: TRIP })
    expect(HANDLERS['delete_rendering']?.(ctx, { placementId: placementOf(TRIP, FAVORITES_BLOCK_ID) })).toEqual({
      kind: 'detached',
      isReference: false,
      unpinned: null,
    })
  })

  it('says nothing of the Library when a row of the member’s own still names it', () => {
    fromBea('edit')
    HANDLERS['update_block']?.(ctx, { id: NOTES, content: `Notes on [[id:${TRIP}][Trip plan]]`, blockType: null })
    expect(HANDLERS['delete_rendering']?.(ctx, { placementId: placementOf(TRIP, HOME_BLOCK_ID) })).toEqual(taken)
    expect(places()).toEqual([SHARED_BLOCK_ID])
  })

  // A node marked ended is waiting for this person's copy to be made, which takes the places the node has
  // (docs/plans/kept-copy.md), so its last place is refused until then.
  it('keeps the last place of a node marked ended until its copy is made, so a Delete loses nothing', () => {
    fromBea('edit')
    db.prepare("UPDATE shared_nodes SET state = 'ended', role = 'view' WHERE node_id = ?").run(TRIP)
    const last = placementOf(TRIP, HOME_BLOCK_ID)
    for (const channel of ['delete_rendering', 'remove_placement']) {
      const { error, changed } = attempt(() => HANDLERS[channel]?.(ctx, { placementId: last }))
      expect([channel, error?.endsWith(SHARED_NODE_STAYS), changed]).toEqual([channel, true, []])
    }
    expect(places()).toContain(HOME_BLOCK_ID)
  })

  // A selection's Delete takes each row as its own Delete does: the member's own go to the Trash, and the node's place goes.
  it.each(['edit', 'view'] as const)('loses its place in a selection a member who can %s deletes, among rows of their own', (role) => {
    fromBea(role)
    const rows = rowPlaces()
    const placementIds = [placementOf(TRIP, HOME_BLOCK_ID), placementOf(LIST, HOME_BLOCK_ID)]
    expect(HANDLERS['delete_renderings']?.(ctx, { placementIds })).toEqual([taken, { kind: 'trashed' }])
    expect(places()).toEqual([SHARED_BLOCK_ID])
    expect(db.prepare('SELECT block_id FROM trash').pluck().all()).toEqual([LIST])
    expect(rowPlaces()).toEqual(rows)
  })

  // The undo of a Delete that took a place away makes the place again, and the undo of a place made takes it away.
  it.each(['edit', 'view'] as const)(
    'is placed again by the undo of taking it out, and taken out by the undo of placing it, for a member who can %s',
    (role) => {
      fromBea(role)
      const rows = rowPlaces()
      const last = placementOf(TRIP, HOME_BLOCK_ID)
      const position = db.prepare('SELECT position FROM placements WHERE id = ?').pluck().get(last) as string
      HANDLERS['delete_rendering']?.(ctx, { placementId: last })
      expect(places()).toEqual([SHARED_BLOCK_ID])
      HANDLERS['create_placement']?.(ctx, { blockId: TRIP, parentId: HOME_BLOCK_ID, position, isReference: false, placementId: last })
      expect(sorted()).toEqual([HOME_BLOCK_ID, SHARED_BLOCK_ID].sort())
      HANDLERS['remove_placement']?.(ctx, { placementId: last })
      HANDLERS['create_placement']?.(ctx, { blockId: TRIP, parentId: NOTES, position: 'a0', isReference: false, placementId: 'p-placed' })
      expect(sorted()).toEqual([NOTES, SHARED_BLOCK_ID].sort())
      HANDLERS['remove_placement']?.(ctx, { placementId: 'p-placed' })
      expect(places()).toEqual([SHARED_BLOCK_ID])
      expectAtHome(rows)
    },
  )

  it('once it is no longer shared, is deleted as any node of the person’s own, and comes back from the Trash whole', () => {
    // What stopping leaves (SN4 step 3): no row of the node in `shared_blocks`, and its home back in the person's outline.
    asSharing(db, () => {
      db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id IN (SELECT id FROM blocks WHERE content = ?)').run(TRIP, 'Shared')
      db.prepare('DELETE FROM shared_blocks WHERE node_id = ?').run(TRIP)
      db.prepare('DELETE FROM shared_nodes WHERE node_id = ?').run(TRIP)
    })
    const last = placementOf(TRIP, HOME_BLOCK_ID)
    expect(HANDLERS['delete_rendering']?.(ctx, { placementId: last })).toEqual({ kind: 'trashed' })
    expect(db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(TRIP)).toBeDefined()
    HANDLERS['restore_block']?.(ctx, { blockId: TRIP })
    expect(db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(TRIP)).toBeUndefined()
    expect(places()).toContain(HOME_BLOCK_ID)
    expect(db.prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position').pluck().all(TRIP)).toEqual(expect.arrayContaining([FERRY, PACK]))
  })
})

// backlog #2393: a paste and a Duplicate make rows in a shared node for a member who can edit, and the rows are the
// node's in the same write. A row that carries a tag or a field, or holds one that does, is refused until they travel
// (step 1c); so is every row made under the Shared node, and under a node this person can only view.
describe('rows pasted or duplicated into a shared node', () => {
  const paste = (parentId: string, text: string) => () => pasteRows(ctx, { target: { kind: 'end', parentId }, payload: null, text })
  const sharedCount = (): number => db.prepare('SELECT COUNT(*) FROM shared_blocks').pluck().get() as number
  const asView = (): void => {
    db.prepare("INSERT INTO shared_nodes (node_id, role, state) VALUES (?, 'view', 'open') ON CONFLICT(node_id) DO UPDATE SET role = 'view'").run(TRIP)
  }
  const COPY = '019b5a10-0000-7000-8000-00000000c001'
  const COPY_CHILD = '019b5a10-0000-7000-8000-00000000c002'
  /** The Duplicate of the packing row the window makes at the key: the row and the map under it, with the window's ids. */
  const copyOfPack = () => () => {
    copyRowsAt(ctx, {
      kind: 'copy',
      parentId: TRIP,
      sources: [{ placementId: placementOf(PACK, TRIP), blockId: PACK }],
      made: [
        { blockId: COPY, placementId: 'p-copy', parentId: TRIP, position: 'b0' },
        { blockId: COPY_CHILD, placementId: 'p-copy-child', parentId: COPY, position: 'a0' },
      ],
      at: AT,
    })
  }

  it('makes the rows of a paste, of a Duplicate and of a copy at the key, each the node’s, for a member who can edit', () => {
    const was = sharedCount()
    const pasted = paste(FERRY, '* Call the harbour office\n** Ask for the timetable\n')()
    const [office] = pasted.rows.map((row) => row.blockId)
    expect(sharedNodeOf(db, office ?? '')).toBe(TRIP)
    expect(sharedCount()).toBe(was + 2)
    const duplicated = duplicateRows(ctx, { rows: [{ placementId: placementOf(PACK, TRIP), blockId: PACK }] })
    expect(sharedNodeOf(db, duplicated.rows[0]?.blockId ?? '')).toBe(TRIP)
    expect(sharedCount()).toBe(was + 4)
    copyOfPack()()
    expect([sharedNodeOf(db, COPY), sharedNodeOf(db, COPY_CHILD)]).toEqual([TRIP, TRIP])
    expect(sharedCount()).toBe(was + 6)
  })

  it.each([
    ['a row that carries a tag', '* Buy a rope  :errand:\n'],
    ['a row that carries a field', '* Buy a rope\n:PROPERTIES:\n:mood: calm\n:END:\n'],
    ['a row that holds a tagged row', '* Buy a rope\n** At the harbour  :errand:\n'],
  ])('refuses %s in the toast’s words, and makes nothing', (_name, text) => {
    const { error, changed } = attempt(paste(TRIP, text))
    expect([toasted(error), changed]).toEqual([true, []])
  })

  it('refuses a Duplicate of a row that carries a field in the toast’s words', () => {
    // The ferry carries the Port field.
    const { error, changed } = attempt(() => duplicateRows(ctx, { rows: [{ placementId: placementOf(FERRY, TRIP), blockId: FERRY }] }))
    expect([toasted(error), changed]).toEqual([true, []])
  })

  it('refuses every row pasted under the Shared node', () => {
    const { error, changed } = attempt(paste(SHARED_BLOCK_ID, '* Call the harbour office\n'))
    expect([toasted(error), changed]).toEqual([true, []])
  })

  it('refuses a paste, a Duplicate and a copy at the key for a member who can only view', () => {
    asView()
    for (const run of [
      paste(TRIP, '* Call the harbour office\n'),
      () => duplicateRows(ctx, { rows: [{ placementId: placementOf(PACK, TRIP), blockId: PACK }] }),
      copyOfPack(),
    ]) {
      const { error, changed } = attempt(run)
      expect([error?.endsWith(SHARED_VIEW_ONLY), changed]).toEqual([true, []])
    }
  })

  it('takes a tagged row pasted outside every shared node, as it always did', () => {
    const was = sharedCount()
    const pasted = paste(NOTES, '* Buy a rope  :errand:\n')()
    expect(db.prepare('SELECT tag FROM block_tags WHERE block_id = ?').pluck().all(pasted.rows[0]?.blockId)).toEqual(['errand'])
    expect(sharedCount()).toBe(was)
  })
})

describe('a workspace that shares nothing', () => {
  it('takes every gesture as it did: the guard reads one row and answers', () => {
    asSharing(db, () => {
      db.prepare('DELETE FROM placements WHERE block_id = ? AND parent_id IN (SELECT id FROM blocks WHERE content = ?)').run(TRIP, 'Shared')
      db.prepare('DELETE FROM shared_blocks').run()
    })
    expect(sharedLockOf(db, FERRY)).toBeNull()
    HANDLERS['set_block_note']?.(ctx, { id: FERRY, note: 'By the east gate' })
    HANDLERS['set_task_state']?.(ctx, { id: FERRY, state: 'todo' })
    HANDLERS['add_tag']?.(ctx, { blockId: PACK, tag: 'errand' })
    HANDLERS['trash_block']?.(ctx, { blockId: MAPS })
    expect(db.prepare('SELECT note, task_state FROM blocks WHERE id = ?').get(FERRY)).toEqual({ note: 'By the east gate', task_state: 'todo' })
    expect(db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(MAPS)).toBeDefined()
  })
})
