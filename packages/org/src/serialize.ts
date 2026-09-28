// SerializeData -> org text.
//
// A faithful port of the Rust `serialize` / `write_block_mem`
// (src-tauri/src/org/mod.rs:1082, :1120). Byte-identity is the acceptance
// criterion, so this file follows docs/plans/a1-org-spec/write-path.md rule by
// rule. Every deviation is a whole-file diff on the user's source of truth.
//
// Shape of the output: the file's preamble as it was read (`#+title:` and
// the like, often none), then the tree, with no footer and no indentation.
// Without a preamble the first byte is the `*` of the Root heading; the last
// is the newline of the final line.
// Blank lines appear only inside a block's note (O6), written as body lines
// after its drawer.

import { formatOrgLink } from '@aleph/shared'
import { flattenOrgLabel, parseOrgLink } from './links.js'
import { noteBodyLines } from './note.js'
import { taskKeywordPrefix } from './task-keyword.js'
import { formatOrgLocalTimestamp, formatOrgTimestamp } from './timestamp.js'
import {
  ANCHOR_IDS,
  DAYS_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  TAGS_BLOCK_ID,
} from './types.js'
import { placementKey, type PropertyDef, type SerializeData } from './serialize-types.js'

const ANCHORS = new Set(ANCHOR_IDS)

/**
 * Calendar pruning. Returns true when the subtree carries nothing worth
 * keeping, in which case the writer emits nothing at all — not even a heading.
 *
 * Without this, merely browsing the calendar writes a year/month/day skeleton
 * into the file forever. The linked/cloned/tag/prop escapes run at EVERY
 * depth, before the depth branch: a day that a pill points at must survive, or
 * the resurrect pass rebuilds it in the Library and the day silently migrates
 * out of the calendar.
 */
function isEmptyCalendarSubtree(
  blockId: string,
  depth: number,
  data: SerializeData,
): boolean {
  if (data.linkedIds.has(blockId)) return false
  if (data.notes.has(blockId)) return false
  if (data.clonedCanonical.has(blockId)) return false
  if ((data.tags.get(blockId)?.length ?? 0) > 0) return false
  if ((data.blockProps.get(blockId)?.length ?? 0) > 0) return false

  const kids = data.children.get(blockId)
  if (kids === undefined) return true
  if (depth >= 3) return kids.length === 0
  return kids.every(c => isEmptyCalendarSubtree(c, depth + 1, data))
}

/**
 * A block that is nothing but a link to a block its parent ALSO holds a
 * placement of. Written drawer-less it reads back as a second placement of
 * the target under the same parent, which the loader collapses into the
 * first — the row the user typed disappears on reload. Its drawer is what
 * keeps it a block of its own. (`convertToClone` refuses to fold it into
 * the existing placement for the same reason.)
 */
function isSecondRendering(content: string, parentId: string, data: SerializeData): boolean {
  const link = parseOrgLink(content)
  if (link === null) return false
  return data.children.get(parentId)?.includes(link.uuid) ?? false
}

const calendarIdsCache = new WeakMap<SerializeData, Set<string>>()

/** Years, months and days: the first three levels under the Days anchor. */
function calendarIds(data: SerializeData): Set<string> {
  let ids = calendarIdsCache.get(data)
  if (ids !== undefined) return ids
  ids = new Set()
  let level = [DAYS_BLOCK_ID]
  for (let depth = 0; depth < 3; depth += 1) {
    level = level.flatMap(id => data.children.get(id) ?? [])
    for (const id of level) ids.add(id)
  }
  calendarIdsCache.set(data, ids)
  return ids
}

/**
 * A block that is nothing but a link to a calendar year, month or day. A date
 * stays a link, so this row is a block of its own holding the link.
 * Written drawer-less it reads back as a placement of the day under this
 * parent: the clone `convertToClone` refuses to make.
 */
function isDateLink(content: string, data: SerializeData): boolean {
  const link = parseOrgLink(content)
  if (link === null) return false
  return calendarIds(data).has(link.uuid)
}

function writeBlock(
  blockId: string,
  level: number,
  out: string[],
  data: SerializeData,
  parentId: string,
  calendarDepth: number | null,
): void {
  if (calendarDepth !== null && calendarDepth >= 1 && calendarDepth <= 3) {
    if (isEmptyCalendarSubtree(blockId, calendarDepth, data)) return
  }

  const isAnchor = ANCHORS.has(blockId)
  // A missing block degrades to empty content and epoch 0 rather than
  // throwing. The Rust does the same, and a save that fails outright is worse
  // than a save that writes one odd line.
  const entry = data.blocks.get(blockId)
  const content = entry?.[0] ?? ''
  const createdAt = entry?.[1] ?? 0

  // A non-canonical placement of a multi-placed block emits ONE link line and
  // stops. Rendering full content at every placement is the bloat regression
  // this logic exists to prevent: each save duplicates the subtree, and the
  // next load turns the copies into independent blocks.
  const canonical = data.clonedCanonical.get(blockId)
  if (canonical !== undefined && canonical !== parentId && !isAnchor) {
    const scheme = data.referencePlacements.has(placementKey(blockId, parentId)) ? 'ref' : 'id'
    out.push(`${'*'.repeat(level)} ${formatOrgLink(blockId, flattenOrgLabel(content), scheme)}\n`)
    return
  }

  const tags = data.tags.get(blockId)
  // EXACTLY two spaces. The reader locates the tag run with a two-space
  // search, so one space would turn the tags back into content.
  const tagSuffix = tags && tags.length > 0 ? `  :${tags.join(':')}:` : ''
  // Note the unconditional single space: empty content emits a trailing
  // space. Stripping it breaks byte identity on every empty block, and Aleph
  // creates empty blocks routinely (a fresh bullet has empty content).
  // A task's keyword goes between the stars and the text (O8).
  const task = data.taskStates.get(blockId)
  out.push(`${'*'.repeat(level)} ${taskKeywordPrefix(task)}${content}${tagSuffix}\n`)
  // When it was done (O8b), and when it is scheduled or due: Org's planning
  // line, directly under the heading and before the drawer, as Emacs writes
  // it.
  const closedAt = data.closedAt.get(blockId)
  const planning = data.planning.get(blockId)
  const planningLine = [
    closedAt !== undefined ? `CLOSED: ${formatOrgLocalTimestamp(closedAt)}` : null,
    planning ?? null,
  ].filter(p => p !== null).join(' ')
  if (planningLine !== '') out.push(`${planningLine}\n`)

  const kind = data.blockKinds.get(blockId)
  const templateTag = data.templateTags.get(blockId)
  const templateSource = data.templateSources.get(blockId)
  const props = data.blockProps.get(blockId)
  const kids = data.children.get(blockId)
  const note = data.notes.get(blockId) ?? ''

  // Fifteen-way disjunction. CLAUDE.md documents five of these; the rest
  // are load-bearing. Dropping them loses the stable :ID: from wrapper blocks,
  // search blocks, template copies, template sources, date links, noted and
  // task links, and clones —
  // each of which then loses data on the very next load.
  const needsDrawer =
    isAnchor ||
    data.linkedIds.has(blockId) ||
    data.clonedCanonical.has(blockId) ||
    (tags?.length ?? 0) > 0 ||
    (props?.length ?? 0) > 0 ||
    (kind !== undefined && kind !== '') ||
    ((kids?.length ?? 0) > 0 && parseOrgLink(content) !== null) || // is_wrapper
    // A sole link with a note: written bare, it reads back as a placement of
    // the target and the note is lost, the same reason a wrapper keeps its.
    (note !== '' && parseOrgLink(content) !== null) ||
    // A task whose text is a sole link, for the same reason (O8), and a sole
    // link with a planning line.
    (task !== undefined && parseOrgLink(content) !== null) ||
    (planning !== undefined && parseOrgLink(content) !== null) ||
    isSecondRendering(content, parentId, data) ||
    isDateLink(content, data) ||
    (templateTag !== undefined && templateTag !== '') ||
    (templateSource !== undefined && templateSource !== '') ||
    data.isTemplateSource.has(blockId)

  if (needsDrawer) {
    // Fixed key order. Alphabetising is invisible to the parser but fails
    // byte comparison on every drawer in the file.
    out.push(':PROPERTIES:\n')
    out.push(`:ID: ${blockId}\n`)
    out.push(`:CREATED: ${formatOrgTimestamp(createdAt)}\n`)
    if (kind !== undefined && kind !== '') {
      out.push(`:KIND: ${kind}\n`)
      if (kind === 'search') {
        const q = data.blockSearchQueries.get(blockId)
        if (q !== undefined) out.push(`:QUERY: ${q}\n`)
      }
    }
    if (templateTag !== undefined && templateTag !== '') {
      out.push(`:TEMPLATE_TAG: ${templateTag}\n`)
    }
    if (templateSource !== undefined && templateSource !== '') {
      out.push(`:TEMPLATE_SOURCE: ${templateSource}\n`)
    }
    // `required` is per-(tag, property), so it belongs to the Fields
    // container rather than to either end of the binding. It cannot go on
    // the binding row itself: that row is a drawer-less sole-link heading,
    // and the absent drawer is exactly what marks it a placement of the
    // definition instead of a block of its own.
    const required = data.requiredByContainer.get(blockId)
    if (required !== undefined && required.length > 0) {
      out.push(`:REQUIRED: ${required.join(' ')}\n`)
    }
    // One line per VALUE: a multi-value property repeats its key. Joining
    // them onto one line is lossy for free text containing whitespace.
    for (const [key, value] of props ?? []) out.push(`:${key}: ${value}\n`)
    out.push(':END:\n')
  }
  // The note: body lines after the drawer (or the heading), before the
  // children. It earns no drawer of its own.
  for (const line of noteBodyLines(note)) out.push(`${line}\n`)

  if (blockId === PROPERTIES_BLOCK_ID) {
    // A definition's heading and drawer are synthesised from
    // property_definitions: walking the block alone loses :TYPE: and :MULTI:
    // on every save. The ORDER, and the rows with no definition behind them,
    // come from the anchor's real placements. Synthesising from the table
    // alone dropped every row that had no definition yet, which is how a
    // property added with + vanished on the next save.
    const childStars = '*'.repeat(level + 1)
    const defsById = new Map(data.propDefs.map(d => [d.id, d]))
    const written = new Set<string>()
    const writeDef = (def: PropertyDef): void => {
      written.add(def.id)
      const kids = data.children.get(def.id) ?? []
      out.push(`${childStars} ${def.name}\n`)
      out.push(':PROPERTIES:\n')
      out.push(`:ID: ${def.id}\n`)
      out.push(`:CREATED: ${formatOrgTimestamp(def.createdAt)}\n`)
      out.push(`:TYPE: ${def.type}\n`)
      out.push(`:MULTI: ${def.multi ? 'true' : 'false'}\n`)
      // Unlike :TYPE: and :MULTI:, these two are written only when they
      // differ from the default the reader applies. Writing them always
      // would add two lines to every definition in the file for no gain,
      // and CLAUDE.md's serialization rules are explicit that the org file
      // stays free of drawer noise nobody needs.
      if (def.valuesMode === 'fixed' || def.valuesMode === 'tagged') out.push(`:VALUES: ${def.valuesMode}\n`)
      if (!def.suggestSaved) out.push(':SUGGEST: false\n')
      out.push(':END:\n')
      for (const line of noteBodyLines(data.notes.get(def.id) ?? '')) out.push(`${line}\n`)
      // The subtree below a definition is ordinary user content — its
      // `Options` container, and anything else the user nested there. Only
      // the heading and the drawer are synthesised.
      for (const child of kids) {
        writeBlock(child, level + 2, out, data, def.id, null)
      }
    }
    for (const childId of data.children.get(PROPERTIES_BLOCK_ID) ?? []) {
      const def = defsById.get(childId)
      if (def !== undefined) {
        if (!written.has(def.id)) writeDef(def)
        continue
      }
      // A row with no definition behind it is written as an ordinary
      // heading. The loader makes every direct child of Properties a
      // definition, so it comes back as one — except a blank row with
      // nothing under it, which would come back as a nameless property.
      // That includes a new definition the user has not named yet: the
      // data layer leaves those out of `propDefs` for the same reason.
      const blank = (data.blocks.get(childId)?.[0] ?? '').trim() === ''
      if (blank && (data.children.get(childId)?.length ?? 0) === 0) continue
      writeBlock(childId, level + 1, out, data, PROPERTIES_BLOCK_ID, null)
    }
    // A definition whose Properties placement is gone (its row was removed
    // while a tag still bound it) is still a definition, and this is the
    // only place it can be written.
    for (const def of data.propDefs) {
      if (!written.has(def.id)) writeDef(def)
    }
    return
  }

  if (blockId === TAGS_BLOCK_ID) {
    const childStars = '*'.repeat(level + 1)
    for (const tagBlockId of data.children.get(TAGS_BLOCK_ID) ?? []) {
      const tagName = data.blocks.get(tagBlockId)?.[0] ?? ''
      // An unnamed tag block drops itself AND its entire subtree.
      if (tagName === '') continue
      // Tag blocks deliberately get no :ID: and no :CREATED: — their identity
      // is their name. Writing one produces a permanent diff.
      out.push(`${childStars} ${tagName}\n`)
      for (const line of noteBodyLines(data.notes.get(tagBlockId) ?? '')) out.push(`${line}\n`)
      // A tag's children are its `Fields` and `Template` containers, which
      // are ordinary blocks and recurse like any other. The `:SCHEMA:` drawer
      // this replaced held a bare uuid list: invisible to a human reading the
      // file, unverifiable by the parser, and silent when it lost entries —
      // which is how every tag lost its bindings, twice.
      for (const child of data.children.get(tagBlockId) ?? []) {
        writeBlock(child, level + 2, out, data, tagBlockId, null)
      }
    }
    return
  }

  // Calendar depth accounting: children of the Days anchor are years (1),
  // then months (2), then days (3). A day's own children are ordinary content.
  let childDepth: number | null
  if (blockId === DAYS_BLOCK_ID) childDepth = 1
  else if (calendarDepth !== null && calendarDepth < 3) childDepth = calendarDepth + 1
  else childDepth = null

  for (const child of kids ?? []) {
    writeBlock(child, level + 1, out, data, blockId, childDepth)
  }
}

/**
 * Render the whole tree, reachable from Root only. A placement subtree not
 * reachable from Root is silently dropped, matching the Rust.
 */
export function serialize(data: SerializeData): string {
  const out: string[] = []
  if (data.preamble !== '') out.push(data.preamble)
  writeBlock(ROOT_BLOCK_ID, 1, out, data, '', null)
  return out.join('')
}
