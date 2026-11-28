// What a change set lands on what a window shows (EA6,
// docs/plans/ea6-every-write-says-what-it-changed.md, The window lands
// change sets): the one map from what the writes changed to the lists the
// window reads again and the topics it notifies. `DataVersion` keeps what is
// on screen and lands what this names, in one commit.
//
// Each rule here is one of the rules `electron/main/change-sets.test.ts`
// holds the main process's change sets to: what a window shows of a block
// changes only where its change set names it, by the kind that lands it.
//
// - A list's rows carry their block, its tags, its counts and marks, and its
//   place in the list's view: a list on screen holding a row whose block is
//   named by any kind that changes those reads that row again, alone where
//   no view orders the list (typing's save reads no list), whole where one
//   does, and a list named is read again where it is on screen.
// - A row's own reads (its counts, its block, whether it can be ticked)
//   follow `block:<id>`; its tags `tags:<id>`; its fields `properties:<id>`,
//   every one of them when a definition or a tag's settings change.
// - Lists of entries (References, a tag's page, inverse relations, the
//   Trash, the pinned rows, Recent, a field's options, a tag's task rows)
//   say which blocks they show and which lists they read (`showBlocks`), and
//   are read again when one is named.
// - A search node's results are read again where the main process names the
//   node (`results`, EA8): its results changed, or hold a block that did.
// - A page's Related is read again where a semantic pass names the page
//   (`related`, EA9), and the index's status at every pass's end (`meaning`).
// - A place whose pin changed (`pins`, docs/plans/map-section.md, part 2)
//   has its Made here read again where a page shows it; the Map takes its
//   pins from the data service's own listener.
// - Whether a row can be ticked depends on where it sits (a day can't be):
//   the rows on screen under a block whose places changed ask again.
// - A row's links draw the tags of the nodes they link to (`RowFacts.links`):
//   a list on screen, or a list of entries, whose rows link to a node whose
//   tags changed, or one that went to the trash or came back, is read again.

import type { ChangeSet, ChangeSetGlobal } from '@aleph/shared'

/** Several change sets as one: what they changed, together. */
export interface Changes {
  seqs: number[]
  blocks: Set<string>
  /** List keys: a parent's id, 'null' for the roots. */
  lists: Set<string>
  places: Set<string>
  tags: Set<string>
  tagNames: Set<string>
  fields: Set<string>
  refs: Set<string>
  queries: Set<string>
  /** Search nodes whose results changed, or hold a block that did (EA8). */
  results: Set<string>
  /** Pages whose Related a semantic pass could have changed (EA9). */
  related: Set<string>
  /** Places whose pin on the Map changed. */
  pins: Set<string>
  globals: Set<ChangeSetGlobal>
  all: boolean
}

/** A list's topic key: a parent's id, or 'null' for the roots. */
export function listKey(parentId: string | null): string {
  return parentId ?? 'null'
}

export function mergeChanges(sets: readonly ChangeSet[]): Changes {
  const c: Changes = {
    seqs: [],
    blocks: new Set(),
    lists: new Set(),
    places: new Set(),
    tags: new Set(),
    tagNames: new Set(),
    fields: new Set(),
    refs: new Set(),
    queries: new Set(),
    results: new Set(),
    related: new Set(),
    pins: new Set(),
    globals: new Set(),
    all: false,
  }
  for (const s of sets) {
    c.seqs.push(s.seq)
    for (const id of s.blocks) c.blocks.add(id)
    for (const id of s.lists) c.lists.add(listKey(id))
    for (const id of s.places) c.places.add(id)
    for (const id of s.tags) c.tags.add(id)
    for (const name of s.tagNames) c.tagNames.add(name)
    for (const id of s.fields) c.fields.add(id)
    for (const id of s.refs) c.refs.add(id)
    for (const id of s.queries) c.queries.add(id)
    for (const id of s.results) c.results.add(id)
    for (const id of s.related) c.related.add(id)
    for (const id of s.pins ?? []) c.pins.add(id)
    for (const g of s.globals) c.globals.add(g)
    if (s.all === true) c.all = true
  }
  return c
}

/** What a list of entries on screen shows: the blocks of its entries, the lists it read, and the nodes its entries link to. */
export interface ShownEntries {
  blocks: ReadonlySet<string>
  lists: ReadonlySet<string>
  links: ReadonlySet<string>
  /**
   * Blocks shown by their own row and places alone, whose lists of children
   * the read doesn't show: the continuous calendar's days. Every write under
   * a day read the 27,000 days of a million-block workspace again, 85 to
   * 400 ms on the main process (EA15b part 19).
   */
  own?: ReadonlySet<string>
}

/** What the window shows, as a landing reads it. */
export interface OnScreen {
  /** Each list on screen by its key, with the blocks of its rows. */
  lists: ReadonlyMap<string, ReadonlySet<string>>
  /** Each list on screen by its key, with the nodes its rows link to. */
  links: ReadonlyMap<string, ReadonlySet<string>>
  /**
   * The lists on screen whose rows can be read alone: no view orders them,
   * no block shows twice in them, and none is the Library, whose rows carry
   * a mark only its whole read gives.
   */
  byRow: ReadonlySet<string>
  /** Each topic of entries on screen, with what it shows. */
  entries: ReadonlyMap<string, ShownEntries>
  /** Every topic subscribed now: the kinds read wherever they show. */
  topics: Iterable<string>
}

export interface Landing {
  /** Lists on screen to read again whole, by key. */
  lists: string[]
  /** Lists on screen to read only some rows of again, by key, with those rows' blocks. */
  rows: Array<[string, string[]]>
  /** Topics to notify besides those lists' own. */
  topics: string[]
}

/** Any search node's or trail's question written: the kept trails, which no id names before they are read, read again. */
export const TRAILS_TOPIC = 'trails'

/** The clippings, which end a link to one in a quote mark (`FileNodesProvider`). */
export const CLIPPINGS_TOPIC = 'clippings'

/**
 * The calendar's days (`useCalendarDays`, `useDayYearCss`), by their own
 * global, and the days they show changed.
 */
export const DAYS_TOPIC = 'days'

/** The semantic index's status: how far a pass has got, at every pass's end (EA9). */
export const SEMANTIC_STATUS_TOPIC = 'semantic-status'

/** How far below a block whose places changed its rows ask again whether they can be ticked: a day sits three below the Calendar. */
const TICK_DEPTH = 4

/** A block id: anything else in `refs` is a file link's path. */
const BLOCK_ID = /^[0-9a-z]{8}-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{12}$/

/**
 * The nodes whose tags a link to them draws, changed: retagged, or gone to
 * the trash or back from it, which the trash names among its blocks.
 */
export function relinkedBy(c: Changes): ReadonlySet<string> {
  return new Set([...c.tags, ...(c.globals.has('trash') ? c.blocks : [])])
}

export function landingFor(c: Changes, screen: OnScreen): Landing {
  const topics = new Set<string>()
  const lists = new Set<string>()
  const definitions = c.globals.has('definitions')
  const tagSettings = c.globals.has('tag-settings')

  // A row shows its block, its tags, its counts and marks, and its own
  // list's count of rows and tasks (`RowFacts`): a block named by any of
  // these changed in every row showing it.
  const rows = new Set<string>([...c.blocks, ...c.tags, ...c.places, ...c.refs, ...c.fields])
  for (const key of c.lists) if (key !== 'null') rows.add(key)
  for (const id of rows) topics.add(`block:${id}`)

  for (const key of c.lists) {
    topics.add(`children:${key}`)
    if (screen.lists.has(key)) lists.add(key)
  }
  const byRow = new Map<string, string[]>()
  for (const [key, blocks] of screen.lists) {
    if (lists.has(key)) continue
    const named = rows.size < blocks.size ? [...rows].filter((id) => blocks.has(id)) : [...blocks].filter((id) => rows.has(id))
    if (named.length === 0) continue
    if (screen.byRow.has(key)) byRow.set(key, named)
    else lists.add(key)
  }
  // A row's links draw their nodes' tags: a node retagged, or one in the
  // trash or back from it, is read again in every list whose rows link to it.
  const relinked = relinkedBy(c)
  if (relinked.size > 0) {
    for (const [key, targets] of screen.links) if (!lists.has(key) && anyIn(targets, relinked)) lists.add(key)
  }
  for (const key of lists) {
    topics.add(`children:${key}`)
    byRow.delete(key)
  }
  for (const key of byRow.keys()) topics.add(`children:${key}`)

  for (const id of c.tags) topics.add(`tags:${id}`)
  for (const id of [...c.fields, ...c.tags]) topics.add(`properties:${id}`)
  for (const id of [...c.refs, ...c.places]) topics.add(`references:${id}`)
  for (const key of c.lists) if (key !== 'null') topics.add(`references:${key}`)
  for (const id of c.refs) topics.add(`inverse:${id}`)
  for (const id of c.pins) topics.add(`inverse:${id}`)
  for (const name of c.tagNames) topics.add(`blocks-by-tag:${name}`)
  for (const id of c.queries) topics.add(`search:${id}`)
  // A search node's results, kept as the writes come (EA8): read again where
  // a change set names it, and nowhere else.
  for (const id of c.results) topics.add(`search:${id}`)
  if (c.queries.size > 0) topics.add(TRAILS_TOPIC)
  // A page's Related, named by a semantic pass whose vectors could change it (EA9).
  for (const id of c.related) topics.add(`related:${id}`)

  // A row's place decides whether it can be ticked: the rows on screen
  // under a block that moved, came or went ask again.
  let level = [...c.places]
  for (let depth = 0; depth < TICK_DEPTH && level.length > 0; depth++) {
    const next: string[] = []
    for (const id of level) {
      for (const row of screen.lists.get(id) ?? []) {
        topics.add(`can-tick:${row}`)
        next.push(row)
      }
    }
    level = next
  }

  // What every row reads from the definitions and the tags' settings: its
  // fields, whether it can be ticked, the named sections pointing at it. A
  // field's heading or part-of switch, its own or a tag's, moves its holders
  // between a named section and References: both are read again.
  if (definitions || tagSettings) {
    for (const topic of screen.topics) {
      if (topic.startsWith('properties:') || topic.startsWith('can-tick:')) topics.add(topic)
      if (definitions && (topic.startsWith('inverse:') || topic.startsWith('references:'))) topics.add(topic)
    }
  }

  // A block's own row and places, its list of children aside.
  const own = new Set<string>([...c.blocks, ...c.places])
  for (const [topic, shown] of screen.entries) {
    if (anyIn(shown.blocks, rows) || anyIn(shown.lists, c.lists) || anyIn(shown.links, relinked) || (shown.own !== undefined && anyIn(shown.own, own))) topics.add(topic)
  }

  if (c.globals.has('trash')) topics.add('trash')
  if (definitions) topics.add('property-definitions')
  if (tagSettings) topics.add('tag-settings')
  // The whole lists the links draw from: the clippings' quote marks.
  if (c.globals.has('clippings')) topics.add(CLIPPINGS_TOPIC)
  if (c.globals.has('days')) topics.add(DAYS_TOPIC)
  if (c.globals.has('meaning')) topics.add(SEMANTIC_STATUS_TOPIC)
  for (const id of c.refs) {
    if (!BLOCK_ID.test(id)) {
      topics.add('file-links')
      break
    }
  }
  return { lists: [...lists], rows: [...byRow], topics: [...topics] }
}

function anyIn(shown: ReadonlySet<string>, named: ReadonlySet<string>): boolean {
  if (shown.size > named.size) {
    for (const id of named) if (shown.has(id)) return true
    return false
  }
  for (const id of shown) if (named.has(id)) return true
  return false
}
