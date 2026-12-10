// The activity log's channel map names every IPC channel, so a channel added
// or renamed in the registry fails here until it is read as a read or a
// write.
import { describe, expect, it } from 'vitest'
import { CHANNEL_NAMES } from '../ipc/registry.js'
import { CHANNELS, READ, UPKEEP, isGesture, type ActionTarget, type Placed } from './activity-channels.js'

describe('the activity log’s channel map', () => {
  it('names every channel the registry routes', () => {
    expect(CHANNEL_NAMES.filter(c => !(c in CHANNELS))).toEqual([])
  })

  it('names no channel the registry lacks', () => {
    expect(Object.keys(CHANNELS).filter(c => !CHANNEL_NAMES.includes(c))).toEqual([])
  })
})

// Which window calls move the role of writing the files (E103,
// docs/plans/e103-role-handover.md): your writes, and Aleph's upkeep never.
describe('your gestures', () => {
  it('are the writes the log keeps, a drag on the Graph and Reset layout; a read or Aleph’s upkeep is none', () => {
    expect(isGesture('update_block', { blockId: 'a', content: 'x' })).toBe(true)
    expect(isGesture('get_or_create_today', {})).toBe(false)
    expect(isGesture('get_or_create_date', { year: 2026, month: 12, day: 1 })).toBe(false)
    expect(isGesture('settle_labels', {})).toBe(false)
    expect(isGesture('history_cut', {})).toBe(false)
    expect(isGesture('open_graph', {})).toBe(false)
    const places = { seq: 1, slots: [0], x: [1], y: [2] }
    expect(isGesture('save_graph_places', { places: { ...places, whole: true } })).toBe(false)
    expect(isGesture('save_graph_places', { places })).toBe(true)
    expect(isGesture('clear_graph_positions', {})).toBe(true)
  })

  it('answer for every channel the registry routes, as the log reads it', () => {
    for (const channel of CHANNEL_NAMES) {
      const use = CHANNELS[channel]
      const expected = channel === 'clear_graph_positions' || channel === 'save_graph_places' || (use !== READ && use !== UPKEEP)
      expect(isGesture(channel, {}), channel).toBe(expected)
    }
  })
})

/** What the log records for a write: the block, its parent, what it made and the detail, as its channel reads them. */
function targetOf(channel: string, args: Record<string, unknown>, result?: unknown, placed: Placed | null = null): ActionTarget {
  const use = CHANNELS[channel]
  if (use === undefined || use === READ || use === UPKEEP) throw new Error(`${channel} is no write`)
  return use.target(args, result, placed)
}

/** A row a call made, as `BlockWithPlacement` carries it. */
const made = (id: string, parent: string) => ({ block: { id }, placement: { parentId: parent } })

// Each write's entry reads its own call: a function reading the wrong key logs a wrong block in activity.db
// (MA11, docs/test-audit.md).
describe('what the log records for a write', () => {
  it('a write about no single node names what it changed in the detail', () => {
    expect(targetOf('rename_tag', { id: 'decoy', blockId: 'decoy', oldName: 'old', newName: 'new' })).toEqual({
      block: null,
      detail: { tag: 'old', to: 'new' },
    })
    expect(targetOf('replace_tag', { old: 'a', next: 'b' })).toEqual({ block: null, detail: { tag: 'a', to: 'b' } })
    expect(targetOf('reorder_property_values', { id: 'decoy', propertyId: 'p' })).toEqual({ block: null, detail: { field: 'p' } })
    expect(targetOf('delete_renderings', { placementIds: ['x', 'y'] })).toEqual({ block: null, detail: { placements: ['x', 'y'] } })
    expect(targetOf('put_tag_back_on_blocks', { tag: 't', items: [{ blockId: 'a' }, { blockId: 'b' }] })).toEqual({
      block: null,
      detail: { tag: 't', blocks: ['a', 'b'] },
    })
    expect(targetOf('put_tag_back_on_blocks', { tag: 't', items: 'none' })).toEqual({ block: null, detail: { tag: 't', blocks: [] } })
  })

  it('an undo or a redo that hands back a receipt names no node', () => {
    expect(targetOf('restore_labels', { receipt: {} })).toEqual({ block: null })
    expect(targetOf('undo_paste_rows', { receipt: {} })).toEqual({ block: null })
    expect(targetOf('unbind_typed_field_row', { bound: { placeholderId: 'ph' } })).toEqual({ block: 'ph' })
    expect(targetOf('unbind_typed_field_row', {})).toEqual({ block: null })
  })

  it('a value added names the holder, the field and the node it points at', () => {
    expect(targetOf('add_property_value', { field: { blockId: 'holder', propertyId: 'prop' }, refBlockId: 'node' })).toEqual({
      block: 'holder',
      detail: { property: 'prop', ref: 'node' },
    })
    expect(targetOf('add_property_value', { field: { blockId: 'holder', propertyId: 'prop' } }).detail).toEqual({ property: 'prop', ref: null })
  })

  it('a field made names itself as the node it made', () => {
    expect(targetOf('create_property_definition', {}, { id: 'def' })).toEqual({ block: 'def', made: ['def'] })
    expect(targetOf('create_property_definition', {}, {})).toEqual({ block: null, made: [] })
  })

  it('a place made names the node and the parent it was asked for', () => {
    expect(targetOf('create_placement', { blockId: 'b', parentId: 'p' })).toEqual({ block: 'b', parent: 'p' })
    expect(targetOf('create_block', { parentId: 'asked' }, made('new', 'landed'))).toEqual({ block: 'new', parent: 'asked', made: ['new'] })
  })

  it('a gesture at the key names its first op, where it stood and where it went, and the kinds of its ops', () => {
    const edit = {
      ops: [
        { kind: 'indent', blockId: 'row', from: { parentId: 'before' }, to: { parentId: 'after' } },
        { kind: 'tick', blockId: 'other' },
      ],
    }
    expect(targetOf('apply_outline_edit', { edit })).toEqual({ block: 'row', parent: 'before', detail: { ops: ['indent', 'tick'], to: 'after' } })
    expect(targetOf('apply_outline_edit', { edit: { ops: [] } })).toEqual({ block: null, parent: null, detail: { ops: [], to: undefined } })
  })

  it('rows pasted, duplicated or kept name the first as the node and all as made', () => {
    const pasted = { rows: [{ blockId: 'a' }, { blockId: 'b' }, {}] }
    expect(targetOf('duplicate_rows', {}, pasted)).toEqual({ block: 'a', made: ['a', 'b'] })
    expect(targetOf('duplicate_rows', {}, { rows: [] })).toEqual({ block: null, made: [] })
    expect(targetOf('keep_trail', {}, { trailId: 'trail', dayId: 'day', pasted })).toEqual({ block: 'trail', parent: 'day', made: ['a', 'b'] })
    expect(targetOf('replace_trail_path', { request: { trailId: 'trail' } }, { pasted })).toEqual({ block: 'trail', made: ['a', 'b'] })
  })

  it('a row made by a link target, a source search, a property’s formula or a capture names it and its parent', () => {
    for (const channel of ['create_link_target', 'create_source_search', 'create_field_formula', 'file_capture']) {
      expect({ channel, target: targetOf(channel, {}, made('new', 'parent')) }).toEqual({ channel, target: { block: 'new', parent: 'parent', made: ['new'] } })
      expect({ channel, target: targetOf(channel, {}, {}) }).toEqual({ channel, target: { block: null, parent: null, made: [] } })
    }
  })

  it('a slot row added names the row and the tag and slot it went in', () => {
    expect(targetOf('add_tag_slot_row', { tagBlockId: 'tag', kind: 'fields' }, { row: made('slot', 'tag') })).toEqual({
      block: 'slot',
      parent: 'tag',
      made: ['slot'],
      detail: { tag: 'tag', slot: 'fields' },
    })
  })

  it('a row restored from removal names its block', () => {
    expect(targetOf('restore_removed_row', { row: { block: { id: 'back' } } })).toEqual({ block: 'back' })
    expect(targetOf('restore_removed_row', {})).toEqual({ block: null })
  })

  it('a connection’s step names the node, the app and the tool, and an undo reads as one', () => {
    expect(targetOf('apply_connection_ops', { id: 'n', app: 'Claude', tool: 'add_note' })).toEqual({ block: 'n', detail: { app: 'Claude', tool: 'add_note' } })
    expect(targetOf('apply_connection_ops', { id: 'n', app: null }).detail).toEqual({ app: null, tool: 'undo' })
    expect(targetOf('apply_connection_ops', { id: 'n', app: 'Claude' }).detail).toEqual({ app: 'Claude', tool: 'redo' })
  })

  it('a write on a placement names the node and parent the placement held before the call', () => {
    expect(targetOf('remove_placement', { placementId: 'pl' }, undefined, { block: 'b', parent: 'p' })).toEqual({ block: 'b', parent: 'p' })
    expect(targetOf('remove_placement', { placementId: 'pl' })).toEqual({ block: null, parent: null })
  })
})
