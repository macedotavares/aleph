// Every write the window can make is in a walk (test audit, section 11.1 item
// 3, docs/plans/test-audit.md): each channel of the activity log's map that is
// a write or Aleph's upkeep routes, in `ipc/registry.ts`, to a service the
// shared walk calls (`test-support/writer-workspace.ts` and its cases in
// `test-support/scenarios.ts`), or sits on the list below with its reason. A
// channel added with no step in a walk fails the first case; a channel on the
// list that a walk has come to call fails the second, so the list only shrinks.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CHANNELS, READ } from './services/activity-channels.js'

const source = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const registry = source('./ipc/registry.ts')
const walk = source('../../test-support/writer-workspace.ts') + source('../../test-support/scenarios.ts')

/** The text of each handler of the registry, by channel: from its key to the next key. */
function handlers(): Map<string, string> {
  const out = new Map<string, string>()
  let current: string | null = null
  for (const line of registry.split('\n')) {
    const key = /^ {2}([a-z][a-z_0-9]*): /u.exec(line)?.[1]
    if (key !== undefined) {
      current = key
      out.set(key, line)
    } else if (current !== null && (line.startsWith('    ') || line.startsWith('  }'))) {
      out.set(current, `${out.get(current) ?? ''}\n${line}`)
    }
  }
  return out
}

/** The services a handler calls: the names of its calls of six letters or more. */
function callsOf(handler: string): string[] {
  const names = new Set([...handler.matchAll(/\b(?:[a-zA-Z]+\.)?([a-z][a-zA-Z]{5,})\(/gu)].map((m) => m[1] ?? ''))
  for (const noise of ['Promise', 'Boolean', 'String', 'Number']) names.delete(noise)
  return [...names]
}

/** Whether the shared walk calls a service the channel routes to. */
const walked = (channel: string): boolean => callsOf(handlers().get(channel) ?? '').some((name) => new RegExp(`\\b${name}\\b`, 'u').test(walk))

const writes = Object.entries(CHANNELS)
  .filter(([, use]) => use !== READ)
  .map(([channel]) => channel)

/** The write and upkeep channels no shared walk reaches, each with what holds it instead. */
const EXCUSED: Readonly<Record<string, string>> = {
  link_unlinked_mention: "the unlinked mentions' walk makes its own step (unlinked-kept.test.ts)",
  keep_device_text: "another computer's text kept: devices.test.ts (W14 asks for the walk across two computers)",
  restore_names: 'an undo of other names: other-names.test.ts',
  remove_tag_from_blocks: "a tag's delete, run over a run of rows: tag-deletion.test.ts (W26)",
  put_tag_back_on_blocks: "a tag's delete undone over a run of rows: tag-deletion.test.ts (W26)",
  get_or_create_tag_block: 'upkeep: a tag made to open it, held by tag-children.test.ts and clippings.test.ts',
  undo_tag_task: "an undo of a tag's task setting: tag-tasks.test.ts and tag-deletion.test.ts",
  remove_schema_property: 'nothing in the window calls it (W8): the cleanup removes the channel',
  set_date_property_value: "a date value's text and repeat: datetime.test.ts and kept-index.test.ts's cases",
  delete_property_definition: "a field deleted: tag-fields.test.ts and kept-index.test.ts's cases; the walk trashes and deletes for good a field",
  restore_removed_value: "an undo of a value removed: value-removal.test.ts's cases",
  unpromote_adhoc_key: 'an undo of an ad-hoc key turned into a field: adhoc-properties.test.ts',
  promote_adhoc_key: "an ad-hoc key turned into a field: adhoc-properties.test.ts, and the holders' and the counts' walks' own steps",
  get_or_create_today: 'upkeep, a read of the clock: the day node made to open it (calendar-today.test.ts); the walk makes days by date',
  delete_renderings: "a selection's Delete in one call: write-line.test.ts, removed-rows.test.ts (W26); the walk deletes a rendering at a time",
  reify_placement_to_wrapper: "a clone given a wrapper at the key: outline-edit.test.ts's walk, through apply_outline_edit's reify op",
  restore_block: 'a row taken away brought back, else restoreBlock: the walk calls restoreBlock, and the case with the connection runs the bring-back op',
  trash_blocks: "a selection's Delete redone in one call: write-line.test.ts, removed-rows.test.ts (W26)",
  restore_blocks: "a selection's Delete undone in one call: trash.test.ts, write-line.test.ts (W26)",
  take_away_made:
    'an undo of a row made, taken away for good: take-away.test.ts; the walk runs it through the connection’s take-away op and the clipboard’s undo',
  empty_trash: 'the Trash emptied: search-words.test.ts, file-nodes.test.ts, tag-deletion.test.ts; the walk deletes for good',
  save_graph_places: "the Graph's places, kept in the folder's .aleph (graph-places.test.ts, kept-index.test.ts)",
  clear_graph_positions: "the Graph's places cleared: graph-kept.test.ts",
  set_asset_width: "an image's width, kept in the folder's .aleph: workspace-files.test.ts, long-reload-save.test.ts",
  set_record_activity: "the activity log's switch, no node: activity-log.test.ts",
  history_close: "a version's index closed, no node: version-indexes.test.ts",
  history_cut: 'a cut at History, no node: workspace-history.test.ts',
}

describe('the write paths of the shared walk', () => {
  it('reach every write and upkeep channel, or the list below gives the reason', () => {
    expect(writes.filter((channel) => !walked(channel) && !(channel in EXCUSED))).toEqual([])
  })

  it('leave on the list only channels no shared walk reaches, and that the registry routes', () => {
    expect(Object.keys(EXCUSED).filter((channel) => walked(channel) || !writes.includes(channel))).toEqual([])
  })

  it('read the registry as it is: a handler for every channel the map names, and calls found in most', () => {
    const found = handlers()
    expect(writes.filter((channel) => !found.has(channel))).toEqual([])
    expect(writes.filter((channel) => callsOf(found.get(channel) ?? '').length === 0).length).toBeLessThan(writes.length / 2)
  })
})
