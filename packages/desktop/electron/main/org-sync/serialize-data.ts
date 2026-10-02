// SQLite -> SerializeData.
//
// Port of the Rust `load_serialize_data`. Eight bulk queries assemble
// everything the writer needs, so the recursive walk in `packages/org` runs
// entirely in memory. An earlier per-block version issued roughly three
// queries per block, which is what made saving a large workspace slow.
//
// See docs/plans/a1-org-spec/write-path.md.

import type { Database } from 'better-sqlite3'
import { formatOrgLink, isTagColorName, type TaskState } from '@aleph/shared'
import {
  FIELDS_KIND,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  TAGS_BLOCK_ID,
  buildPropertySlugIndex,
  escapeOrgLabel,
  flattenOrgLabel,
  parsePropertyValues,
  placementKey,
  propertyDrawerKey,
  type PropertyDef,
  type SerializeData,
} from '@aleph/org'

/**
 * Collect every `[[id:…` target in `content`.
 *
 * The scan resumes at the closing bracket rather than past it, so a nested
 * link is found too. Under-collecting is the dangerous direction: a target
 * that loses its `:ID:` leaves every pill pointing at it dangling, and the
 * resurrection pass then rebuilds it as a duplicate Library stub.
 */
function collectLinkedIds(content: string, into: Set<string>): void {
  const needle = '[[id:'
  let search = content
  for (;;) {
    const start = search.indexOf(needle)
    if (start === -1) break
    const rest = search.slice(start + needle.length)
    const end = rest.indexOf(']')
    if (end === -1) break
    into.add(rest.slice(0, end))
    search = rest.slice(end)
  }
}

/** Every block a saved search's JSON names: relation targets and ref values. */
function collectQueryTargets(json: string, into: Set<string>): void {
  let query: unknown
  try {
    query = JSON.parse(json)
  } catch {
    return
  }
  const walk = (node: unknown): void => {
    if (node === null || typeof node !== 'object') return
    const n = node as Record<string, unknown>
    if (n.kind === 'relation' && typeof n.target === 'string') into.add(n.target)
    if (Array.isArray(n.values)) {
      for (const v of n.values) {
        const ref = (v as { refBlockId?: unknown } | null)?.refBlockId
        if (typeof ref === 'string' && ref !== '') into.add(ref)
      }
    }
    if (Array.isArray(n.children)) n.children.forEach(walk)
    if (n.child !== undefined) walk(n.child)
  }
  walk((query as { filter?: unknown } | null)?.filter)
}

export function loadSerializeData(db: Database): SerializeData {
  // 1. Non-trashed blocks, plus the system-level discriminators.
  const blocks = new Map<string, readonly [string, number, number?]>()
  const blockKinds = new Map<string, string>()
  const templateTags = new Map<string, string>()
  const templateSources = new Map<string, string>()
  const isTemplateSource = new Set<string>()
  const notes = new Map<string, string>()
  const taskStates = new Map<string, TaskState>()
  const closedAt = new Map<string, number>()
  const planning = new Map<string, string>()

  for (const r of db
    .prepare(
      'SELECT id, content, created_at, updated_at, kind, template_tag, template_source_id, note, task_state, closed_at, planning FROM blocks ' +
        'WHERE id NOT IN (SELECT block_id FROM trash)',
    )
    .all() as Array<{
    id: string
    content: string
    created_at: number
    updated_at: number
    kind: string | null
    template_tag: string | null
    template_source_id: string | null
    note: string
    task_state: string | null
    closed_at: number | null
    planning: string | null
  }>) {
    if (r.kind !== null && r.kind !== '') blockKinds.set(r.id, r.kind)
    if (r.note !== '') notes.set(r.id, r.note)
    if (r.task_state === 'todo' || r.task_state === 'done') taskStates.set(r.id, r.task_state)
    if (r.task_state === 'done' && r.closed_at !== null) closedAt.set(r.id, r.closed_at)
    if (r.planning !== null && r.planning !== '') planning.set(r.id, r.planning)
    if (r.template_tag !== null && r.template_tag !== '') templateTags.set(r.id, r.template_tag)
    if (r.template_source_id !== null && r.template_source_id !== '') {
      templateSources.set(r.id, r.template_source_id)
      // A source is a heading of its own, never a value's line (`ownLine`).
      isTemplateSource.add(r.template_source_id)
    }
    blocks.set(r.id, [r.content, r.created_at, r.updated_at] as const)
  }

  const blockSearchQueries = new Map<string, string>(
    (
      db.prepare('SELECT block_id, query_json FROM block_search_queries').all() as Array<{
        block_id: string
        query_json: string
      }>
    ).map(r => [r.block_id, r.query_json]),
  )

  // 2. Tags, already ascending so the writer's suffix order is fixed.
  const tags = new Map<string, string[]>()
  for (const r of db
    .prepare('SELECT block_id, tag FROM block_tags ORDER BY block_id, tag ASC')
    .all() as Array<{ block_id: string; tag: string }>) {
    const list = tags.get(r.block_id)
    if (list) list.push(r.tag)
    else tags.set(r.block_id, [r.tag])
  }

  // 3. Children in position order. `position` is a fractional-index TEXT key
  //    compared BYTE-wise by SQLite, which is what makes a9 sort before b00.
  const children = new Map<string, string[]>()
  for (const r of db
    .prepare(
      'SELECT p.parent_id, p.block_id FROM placements p ' +
        'WHERE p.block_id NOT IN (SELECT block_id FROM trash) ' +
        'ORDER BY p.parent_id, p.position ASC',
    )
    .all() as Array<{ parent_id: string | null; block_id: string }>) {
    if (r.parent_id === null) continue
    const list = children.get(r.parent_id)
    if (list) list.push(r.block_id)
    else children.set(r.parent_id, [r.block_id])
  }

  // 4. Linked ids, scanned from content in memory — no extra query.
  const linkedIds = new Set<string>()
  for (const [content] of blocks.values()) collectLinkedIds(content, linkedIds)
  // Before step 5 adds the value refs: which blocks another block's content
  // points at. A value block in this set has to keep its id.
  const contentLinked = new Set(linkedIds)

  // 4b. A saved search's targets are links too: a relation's target and a
  //     clause value that names a block. Without a drawer such a block came
  //     back under a fresh id and the clause found nothing.
  for (const json of blockSearchQueries.values()) collectQueryTargets(json, linkedIds)

  // 5. Property values, bulk. Every ref target also counts as linked, with no
  //    trash filter: a value on a trashed block still keeps its target alive.
  const propValues = new Map<string, Array<[string, string | null]>>()
  const valueRefCount = new Map<string, number>()
  for (const r of db
    .prepare(
      'SELECT property_id, value, ref_block_id FROM block_property_values ORDER BY property_id, position ASC',
    )
    .all() as Array<{ property_id: string; value: string; ref_block_id: string | null }>) {
    if (r.ref_block_id !== null) {
      linkedIds.add(r.ref_block_id)
      valueRefCount.set(r.ref_block_id, (valueRefCount.get(r.ref_block_id) ?? 0) + 1)
    }
    const list = propValues.get(r.property_id)
    const entry: [string, string | null] = [r.value, r.ref_block_id]
    if (list) list.push(entry)
    else propValues.set(r.property_id, [entry])
  }

  // 6a. Property definitions, trashed ones excluded: the loader un-trashes
  //     any block present in the file, so writing one resurrects it. The
  //     order here is only the fallback for a definition with no Properties
  //     placement; the anchor's placements order the rest.
  const propDefs: PropertyDef[] = (
    db
      .prepare(
        'SELECT pd.id AS id, b.content AS name, pd.type AS type, pd.multi AS multi, ' +
          'pd.values_mode AS values_mode, pd.suggest_saved AS suggest_saved, ' +
          'b.created_at AS created_at, MAX(b.updated_at, pd.updated_at) AS updated_at ' +
          'FROM property_definitions pd JOIN blocks b ON b.id = pd.id ' +
          'WHERE pd.id NOT IN (SELECT block_id FROM trash) ' +
          // A nameless definition nothing uses is a row the user has not
          // typed into yet; written, it would load back as a nameless
          // property. One that IS used — bound in a Fields container, holding
          // options, carrying values — is kept, or those would dangle.
          "AND NOT (TRIM(b.content) = '' " +
          'AND NOT EXISTS (SELECT 1 FROM placements p WHERE p.block_id = pd.id AND p.parent_id != ?) ' +
          'AND NOT EXISTS (SELECT 1 FROM placements c WHERE c.parent_id = pd.id) ' +
          'AND NOT EXISTS (SELECT 1 FROM block_properties bp WHERE bp.property_id = pd.id)) ' +
          'ORDER BY b.created_at ASC',
      )
      .all(PROPERTIES_BLOCK_ID) as Array<{
      id: string
      name: string
      type: string
      multi: number
      values_mode: string
      suggest_saved: number
      created_at: number
      updated_at: number
    }>
  ).map(r => ({
    id: r.id,
    name: r.name,
    type: r.type,
    multi: r.multi !== 0,
    valuesMode: r.values_mode,
    suggestSaved: r.suggest_saved !== 0,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }))

  const propDefNames = new Map(propDefs.map(d => [d.id, d.name]))
  const slugIndex = buildPropertySlugIndex(propDefs.map(d => ({ id: d.id, name: d.name })))

  // 6b. One drawer entry per VALUE. A property row with no values contributes
  //     nothing at all — not even an empty key line.
  const propRows = db
    .prepare(
      'SELECT bp.block_id, bp.id, bp.key, bp.property_id FROM block_properties bp ' +
        'ORDER BY bp.block_id, bp.created_at ASC',
    )
    .all() as Array<{ block_id: string; id: string; key: string; property_id: string | null }>
  const holders = new Set(
    propRows.filter(r => (propValues.get(r.id)?.length ?? 0) > 0).map(r => r.block_id),
  )
  const placed = new Set([...children.values()].flat())

  // A value whose block holds text beside a pill is written on its line,
  // whole: `:director: Directed by [[id:X][Chen Ka-wing]]` (O5). The block has
  // no heading to carry that content, and a Library placement would count as
  // a second rendering and turn the cell into a pill. So only when the line
  // says everything the block holds: no placement, children, tags, properties
  // or kind, one value pointing at it, nothing linking to it, and content the
  // parser reads back as one whole value. Anything else keeps its id link,
  // whose label resurrects it at the next load — except that a label
  // flattens links, so a draft holding a `[[file:…]]` attachment
  // (docs/plans/attachments.md, decided 2026-10-02: an image value stays a
  // literal) must write its own line too, or the link dies with the label.
  const ownLine = (refId: string): string | null => {
    const content = blocks.get(refId)?.[0]
    if (content === undefined || content.includes('\n')) return null
    if (!content.includes('[[id:') && !content.includes('[[file:')) return null
    if (placed.has(refId) || children.has(refId) || tags.has(refId) || holders.has(refId)) return null
    if (blockKinds.has(refId) || templateTags.has(refId) || templateSources.has(refId)) return null
    if (isTemplateSource.has(refId) || contentLinked.has(refId) || notes.has(refId)) return null
    if ((valueRefCount.get(refId) ?? 0) !== 1) return null
    const line = content.trim()
    const read = parsePropertyValues(line)
    return read.length === 1 && read[0]![1] === null && read[0]![0] === line ? line : null
  }

  const blockProps = new Map<string, Array<readonly [string, string]>>()
  for (const r of propRows) {
    const vals = propValues.get(r.id)
    if (vals === undefined || vals.length === 0) continue

    // A null property_id means an ad-hoc key, written back VERBATIM — not
    // slugified, not validated.
    const serializedKey =
      r.property_id !== null
        ? propertyDrawerKey(r.property_id, propDefNames.get(r.property_id) ?? r.key, slugIndex)
        : r.key

    const entries = blockProps.get(r.block_id) ?? []
    for (const [value, refId] of vals) {
      const line = refId !== null ? ownLine(refId) : null
      entries.push(
        line !== null
          ? ([serializedKey, line] as const)
          : refId !== null
            ? ([serializedKey, `[[id:${refId}][${escapeOrgLabel(flattenOrgLabel(value))}]]`] as const)
            : ([serializedKey, value] as const),
      )
    }
    blockProps.set(r.block_id, entries)
  }

  // 7. Canonical placement: for a block with more than one placement, one
  //    renders full content and the rest emit a one-line link. Only
  //    placements the writer will reach count: under a parent reachable from
  //    Root (a trashed block is never a child in `children`, so its subtree
  //    is not reached). Counting a placement under a trashed parent, and
  //    picking it, wrote the heading nowhere: the clone came back from the
  //    next load as a bare label with no children.
  //
  //    Among the reachable ones, a node's Library entry wins: the Library is
  //    its home, and every other placement is a clone
  //    (docs/plans/library-home-clones.md, D1, 2026-09-27; this reverses
  //    O7's "keeps its full heading where the user put it"). With no
  //    Library entry, the EARLIEST-inserted (lowest rowid) wins, which is the
  //    one that came first in the file. The Library rule also keeps a save
  //    stable: the earliest-inserted rule alone moved a heading on the next
  //    load when filing added the Library entry after the node's own
  //    placement, since the Library comes earlier in the file.
  const clonedCanonical = new Map<string, string>()
  {
    const reachable = new Set<string>()
    const stack = [ROOT_BLOCK_ID]
    while (stack.length > 0) {
      const id = stack.pop()!
      if (reachable.has(id)) continue
      reachable.add(id)
      for (const child of children.get(id) ?? []) stack.push(child)
    }
    const byBlock = new Map<string, string[]>()
    for (const r of db
      .prepare(
        'SELECT block_id, parent_id FROM placements ' +
          'WHERE block_id NOT IN (SELECT block_id FROM trash) AND parent_id IS NOT NULL ' +
          'ORDER BY rowid ASC',
      )
      .all() as Array<{ block_id: string; parent_id: string }>) {
      if (!reachable.has(r.parent_id)) continue
      const list = byBlock.get(r.block_id)
      if (list) list.push(r.parent_id)
      else byBlock.set(r.block_id, [r.parent_id])
    }
    for (const [blockId, parents] of byBlock) {
      // Only multi-placed blocks are clones; a single-placement block renders
      // in full where it sits.
      if (parents.length > 1) {
        clonedCanonical.set(blockId, parents.includes(LIBRARY_BLOCK_ID) ? LIBRARY_BLOCK_ID : parents[0]!)
      }
    }
    // A definition is written in full under Properties whatever its
    // placements say, so every other placement of it has to be a link.
    // Left to the earliest-rowid rule, a definition whose Properties row
    // was removed would be written in full twice, with the same :ID:.
    for (const def of propDefs) clonedCanonical.set(def.id, PROPERTIES_BLOCK_ID)
  }

  // 7b. Which placements are references, so a non-canonical one picks `ref:`
  //     rather than `id:`. Losing this collapses the
  //     categorization-vs-reference distinction on the next load.
  const referencePlacements = new Set(
    (
      db
        .prepare(
          'SELECT block_id, parent_id FROM placements ' +
            'WHERE is_reference = 1 AND parent_id IS NOT NULL ' +
            'AND block_id NOT IN (SELECT block_id FROM trash)',
        )
        .all() as Array<{ block_id: string; parent_id: string }>
    ).map(r => placementKey(r.block_id, r.parent_id)),
  )

  // 8. Tag bindings, grouped into runs by change-of-tag. `position ASC` is the
  //    schema's column order as the user arranged it.
  const tagProps: Array<readonly [string, Array<readonly [string, string]>]> = []
  let currentTag: string | null = null
  for (const r of db
    .prepare(
      'SELECT tp.tag AS tag, tp.property_id AS property_id, b.content AS name ' +
        'FROM tag_properties tp JOIN blocks b ON b.id = tp.property_id ' +
        'ORDER BY tp.tag ASC, tp.position ASC',
    )
    .all() as Array<{ tag: string; property_id: string; name: string }>) {
    if (currentTag !== r.tag) {
      currentTag = r.tag
      tagProps.push([r.tag, [[r.property_id, r.name] as const]] as const)
    } else {
      tagProps[tagProps.length - 1]![1].push([r.property_id, r.name] as const)
    }
  }

  // 8b. `required` per Fields container. Resolved from the tag NAME the
  //     table keys on to the container block that now holds the bindings,
  //     because the writer emits the drawer key on the container. Each field
  //     is named by the key its values carry in a drawer (`rating`), so the
  //     line reads in Emacs; a definition the index doesn't know keeps its id.
  const requiredByContainer = new Map<string, string[]>()
  for (const r of db
    .prepare(
      'SELECT fields.id AS container_id, tp.property_id AS property_id ' +
        'FROM tag_properties tp ' +
        'JOIN placements tagp ON tagp.parent_id = ? ' +
        'JOIN blocks tagb ON tagb.id = tagp.block_id AND tagb.content = tp.tag ' +
        'JOIN placements fp ON fp.parent_id = tagb.id ' +
        'JOIN blocks fields ON fields.id = fp.block_id AND fields.kind = ? ' +
        'WHERE tp.required = 1 ORDER BY tp.position ASC',
    )
    .all(TAGS_BLOCK_ID, FIELDS_KIND) as Array<{ container_id: string; property_id: string }>) {
    const name = propDefNames.get(r.property_id)
    const key = name === undefined ? r.property_id : propertyDrawerKey(r.property_id, name, slugIndex)
    const list = requiredByContainer.get(r.container_id)
    if (list) list.push(key)
    else requiredByContainer.set(r.container_id, [key])
  }

  // 9. Tag colours (docs/plans/tag-colours.md), on the live tag blocks: a
  //    trashed tag keeps its row for undo and is not written; a blank row
  //    has no heading to carry one.
  const tagColors = new Map<string, string>()
  for (const r of db
    .prepare(
      'SELECT c.tag_id AS tag_id, c.color AS color FROM tag_colors c ' +
        'JOIN placements p ON p.block_id = c.tag_id ' +
        'JOIN blocks b ON b.id = c.tag_id ' +
        "WHERE p.parent_id = ? AND b.content != '' " +
        'AND b.id NOT IN (SELECT block_id FROM trash)',
    )
    .all(TAGS_BLOCK_ID) as Array<{ tag_id: string; color: string }>) {
    if (isTagColorName(r.color)) tagColors.set(r.tag_id, r.color)
  }

  // 10. The tags each tag extends (docs/plans/t7-tag-inheritance.md), by
  //     their names at this save, in the tag's order. A trashed or blank
  //     parent is left out, so deleting a tag takes it out of every
  //     `:EXTENDS:` that named it; the link stays in the index for undo.
  const tagExtends = new Map<string, string[]>()
  for (const r of db
    .prepare(
      'SELECT e.tag_id AS tag_id, b.content AS name FROM tag_extends e ' +
        'JOIN blocks b ON b.id = e.parent_id ' +
        'JOIN placements p ON p.block_id = e.parent_id ' +
        "WHERE p.parent_id = ? AND b.content != '' " +
        'AND e.parent_id NOT IN (SELECT block_id FROM trash) ' +
        'ORDER BY e.tag_id, e.position ASC',
    )
    .all(TAGS_BLOCK_ID) as Array<{ tag_id: string; name: string }>) {
    const list = tagExtends.get(r.tag_id)
    if (list) list.push(r.name)
    else tagExtends.set(r.tag_id, [r.name])
  }

  // 11. Each tag's task setting (docs/plans/t9-tag-driven-tasks.md), its
  //     field and options as links with their names at this save. A link to
  //     a block that is gone is left out.
  const tagTasks = new Map<string, { mode: string; field: string | null; done: string | null; todo: string | null }>()
  const liveContent = db.prepare('SELECT content FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)').pluck()
  const link = (id: string | null): string | null => {
    if (id === null) return null
    const label = liveContent.get(id) as string | undefined
    return label === undefined ? null : formatOrgLink(id, label)
  }
  for (const r of db
    .prepare(
      'SELECT t.tag_id AS tag_id, t.mode AS mode, t.field_id AS field_id, t.done_id AS done_id, t.todo_id AS todo_id ' +
        'FROM tag_tasks t JOIN placements p ON p.block_id = t.tag_id ' +
        'WHERE p.parent_id = ? AND t.tag_id NOT IN (SELECT block_id FROM trash)',
    )
    .all(TAGS_BLOCK_ID) as Array<{ tag_id: string; mode: string; field_id: string | null; done_id: string | null; todo_id: string | null }>) {
    tagTasks.set(r.tag_id, { mode: r.mode, field: link(r.field_id), done: link(r.done_id), todo: link(r.todo_id) })
  }

  return {
    blocks,
    tags,
    children,
    linkedIds,
    clonedCanonical,
    referencePlacements,
    blockProps,
    propDefs,
    tagProps,
    requiredByContainer,
    blockKinds,
    blockSearchQueries,
    templateTags,
    templateSources,
    notes,
    taskStates,
    closedAt,
    planning,
    tagColors,
    tagExtends,
    tagTasks,
    preamble:
      (db.prepare('SELECT text FROM org_preamble WHERE id = 1').get() as { text: string } | undefined)?.text ?? '',
  }
}
