// org text -> OrgBlock[]
//
// A faithful port of the Rust `parse` (src-tauri/src/org/mod.rs:2227): a flat,
// single-pass, line-oriented scanner. No tree, and no org features beyond
// headings, property drawers and body lines, which are a block's note (O6).
//
// WHY A SCANNER RATHER THAN uniorg's AST. Aleph's format is a strict subset of
// org with deliberately stricter rules, and `uniorg-parse` diverges from the
// Rust in four measured ways (probed 2026-09-11):
//
//   | Construct                      | Rust            | uniorg          |
//   |--------------------------------|-----------------|-----------------|
//   | indented `:PROPERTIES:`        | ignored         | accepted        |
//   | drawer before the first heading| discarded       | attached to it  |
//   | bare `***` (no trailing space) | empty heading   | dropped         |
//   | drawer with no `:END:`         | entries kept    | dropped         |
//
// Two of those corrupt data: attaching a stray drawer gives a block an `:ID:`
// that is not its own, and dropping a stars-only heading reparents its whole
// subtree. uniorg exposes no source positions from `.parse()`, so guarding
// them requires a raw line scan regardless — i.e. this function. uniorg is
// retained as a test-only cross-check (see uniorg-crosscheck.test.ts) and as
// the spike's oracle, where it earns its place.
//
// None of the four divergences is live in the corpus: across all five real
// files every drawer is balanced and at column zero, and there are no
// stars-only headings without a trailing space.
//
// Since 2026-09-28 the scanner also reads what Emacs writes into a file
// (`docs/plans/emacs-org-file.md`, changes 1–3): an indented drawer directly
// under a heading (`org-adapt-indentation`) is the block's drawer, where one
// anywhere else is still note text; `:END:` closes only the property drawer,
// so a `:LOGBOOK:` drawer stays whole in the note; `SCHEDULED:` and
// `DEADLINE:` on the planning line are kept; and the lines before the first
// heading are the file's preamble (`parsePreamble`).

import { parseInverseFor, parsePartOfFor, type TagInverse, type TagPartOf } from './tag-field-settings.js'
import { parseAliases } from './aliases.js'
import { readHeadingLine } from './heading-line.js'
import { normalizeNote, unescapeNoteLine } from './note.js'
import { isSrcEnd, readSrcBegin, readSrcLine } from './src-block.js'
import { isQuoteBegin, isQuoteEnd, joinQuoteLines } from './quote-block.js'
import { createdOfId, parseCreatedValue, parseOrgLocalTimestamp } from './timestamp.js'
import { RESERVED_KEYS, type OrgBlock, type OrgTagTask } from './types.js'
import { foldPropertiesOutlines } from './properties-outline.js'
import { CODE_KIND, present, QUOTE_KIND, type TaskState } from '@aleph/shared'
import { scanHeadings } from './cut.js'

/**
 * Rust's `str::lines()`: split on \n, drop one trailing \r per line, and do
 * NOT yield a final empty element when the input ends with \n.
 * JS `split('\n')` differs on that last point.
 */
function rustLines(content: string): string[] {
  const parts = content.split('\n')
  if (parts.length > 0 && parts[parts.length - 1] === '') parts.pop()
  return parts.map(l => (l.endsWith('\r') ? l.slice(0, -1) : l))
}

/** Rust's `trim_end()` — Unicode whitespace. */
function trimEnd(s: string): string {
  return s.replace(/\s+$/u, '')
}

/** Rust's `trim_start()`. */
function trimStart(s: string): string {
  return s.replace(/^\s+/u, '')
}

/** A heading line: stars, then a space or nothing. */
function isHeading(t: string): boolean {
  if (!t.startsWith('*')) return false
  let stars = 0
  while (stars < t.length && t[stars] === '*') stars++
  return stars === t.length || t[stars] === ' '
}

/**
 * The lines before the first heading (`#+title:`, `#+startup:`, a `-*-`
 * line), as the file holds them, each ending in a newline. They belong to no
 * block, so the writer puts them back first. Empty when there are none, or
 * only blank lines.
 */
export function parsePreamble(content: string): string {
  const lines: string[] = []
  for (const line of rustLines(content)) {
    if (isHeading(trimEnd(line))) break
    lines.push(line)
  }
  if (lines.every(l => l.trim() === '')) return ''
  return lines.map(l => `${l}\n`).join('')
}

const PLANNING_ENTRY = /(CLOSED|SCHEDULED|DEADLINE):\s*(\[[^\]]*\]|<[^>]*>)/gu

/**
 * Org's planning line, directly under the heading: `CLOSED:`, `SCHEDULED:`
 * and `DEADLINE:`, each with its timestamp, and nothing else on the line.
 * `CLOSED:` is a done task's time (O8b); the others are kept as written, for
 * Emacs's agenda. Null for a line that is not one, or whose `CLOSED:` time
 * doesn't read, so it stays note text as before.
 */
function parsePlanning(line: string, zone: string): { closedAt: number | null; planning: string | null } | null {
  if (!/^(CLOSED|SCHEDULED|DEADLINE): /u.test(line)) return null
  if (line.replace(PLANNING_ENTRY, '').trim() !== '') return null
  let closedAt: number | null = null
  const kept: string[] = []
  for (const [, keyword, stamp] of line.matchAll(PLANNING_ENTRY)) {
    if (keyword === 'CLOSED') {
      closedAt = parseOrgLocalTimestamp(present(stamp), zone)
      if (closedAt === null) return null
    } else {
      kept.push(`${String(keyword)}: ${String(stamp)}`)
    }
  }
  return { closedAt, planning: kept.length > 0 ? kept.join(' ') : null }
}

interface Accum {
  level: number
  content: string
  id: string | null
  tags: string[]
  createdAt: number | null
  updatedAt: number | null
  aliases: string[]
  properties: Array<[string, string]>
  propType: string | null
  propMulti: boolean | null
  propValuesMode: string | null
  propSuggest: boolean | null
  propDefault: string | null
  propSetBy: string | null
  propInverse: string | null
  propPartOf: boolean
  propFromParent: boolean
  propInverseFor: TagInverse[]
  propPartOfFor: TagPartOf[]
  requiredIds: string[]
  hiddenKeys: string[]
  templateDeleted: string[]
  kind: string | null
  queryJson: string | null
  trailFrom: string | null
  trailTo: string | null
  viewSort: string | null
  viewGroup: string | null
  viewFilter: string | null
  viewWhere: string | null
  viewShow: string | null
  templateTag: string | null
  templateSourceId: string | null
  color: string | null
  extends: string[]
  tagChildren: string | null
  tagTask: OrgTagTask | null
  tagClippings: boolean
  noteLines: string[]
  task: TaskState | null
  closedAt: number | null
  planning: string | null
  lastRepeat: number | null
  trashedAt: number | null
  trashedFrom: string[]
  /** Lines read since the heading, to spot a planning line right under it. */
  bodyLines: number
  /** The first of those was the planning line. */
  planningRead: boolean
  /**
   * A code block's source block (C3): the begin line's indent while inside
   * it, null outside. Only a `:KIND: code` heading's first one is read.
   */
  srcIndent: string | null
  /** The source block was read, so a later one is note text. */
  srcRead: boolean
  codeLines: string[]
  codeHeader: string | null
  /**
   * A quote block's Org quote block (MD2): open while inside it. Only a
   * `:KIND: quote` heading's first one is read.
   */
  quoteOpen: boolean
  /** The quote block was read, so a later one is note text. */
  quoteRead: boolean
  quoteLines: string[]
  /** `:NOTER_PAGE:`, as written. */
  clipPlace: string | null
  /** `:NOTER_DOCUMENT:`, as written (MD2b). */
  clipDocument: string | null
  origin: string | null
  changedBy: string | null
  madeAt: string | null
  geo: string | null
  radius: string | null
  quiet: boolean
  role: string | null
  propertyOf: string | null
}

function emptyAccum(): Accum {
  return {
    level: 0,
    content: '',
    id: null,
    tags: [],
    createdAt: null,
    updatedAt: null,
    aliases: [],
    properties: [],
    propType: null,
    propMulti: null,
    propValuesMode: null,
    propSuggest: null,
    propDefault: null,
    propSetBy: null,
    propInverse: null,
    propPartOf: false,
    propFromParent: false,
    propInverseFor: [],
    propPartOfFor: [],
    requiredIds: [],
    hiddenKeys: [],
    templateDeleted: [],
    kind: null,
    queryJson: null,
    trailFrom: null,
    trailTo: null,
    viewSort: null,
    viewGroup: null,
    viewFilter: null,
    viewWhere: null,
    viewShow: null,
    templateTag: null,
    templateSourceId: null,
    color: null,
    extends: [],
    tagChildren: null,
    tagTask: null,
    tagClippings: false,
    noteLines: [],
    task: null,
    closedAt: null,
    planning: null,
    lastRepeat: null,
    trashedAt: null,
    trashedFrom: [],
    bodyLines: 0,
    planningRead: false,
    srcIndent: null,
    srcRead: false,
    codeLines: [],
    codeHeader: null,
    quoteOpen: false,
    quoteRead: false,
    quoteLines: [],
    clipPlace: null,
    clipDocument: null,
    origin: null,
    changedBy: null,
    madeAt: null,
    geo: null,
    radius: null,
    quiet: false,
    role: null,
    propertyOf: null,
  }
}

/** `:KIND:`-style fields coerce the empty string to null. */
function emptyToNull(v: string): string | null {
  const s = v.trim()
  return s === '' ? null : s
}

/**
 * The blocks of `content`, a node's Properties outline read into its values
 * (`foldPropertiesOutlines`, docs/plans/fields-as-rows.md).
 */
export function parse(content: string, zone: string): OrgBlock[] {
  return foldPropertiesOutlines(parseLines(content, zone))
}

/** The blocks of `content` as its lines write them. */
function parseLines(content: string, zone: string): OrgBlock[] {
  const blocks: OrgBlock[] = []
  let cur = emptyAccum()
  let inProps = false
  let hasBlock = false

  const push = (): void => {
    // A code block's content is its code (C3). Text on its heading, which
    // only Emacs writes, opens the note; a code heading with no source block
    // keeps its heading text as the code.
    const isCode = cur.kind === CODE_KIND && cur.srcRead
    // A quote block's content is its passage (MD2), the same way.
    const isQuote = cur.kind === QUOTE_KIND && cur.quoteRead
    const noteLines = (isCode || isQuote) && cur.content !== '' ? [cur.content, ...cur.noteLines] : cur.noteLines
    blocks.push({
      level: cur.level,
      content: isCode ? cur.codeLines.join('\n') : isQuote ? joinQuoteLines(cur.quoteLines) : cur.content,
      codeHeader: isCode ? cur.codeHeader : null,
      clipPlace: cur.kind === QUOTE_KIND ? cur.clipPlace : null,
      clipDocument: cur.clipDocument,
      origin: cur.origin,
      changedBy: cur.changedBy,
      madeAt: cur.madeAt,
      geo: cur.geo,
      radius: cur.radius,
      quiet: cur.quiet,
      role: cur.role,
      propertyOf: cur.propertyOf,
      id: cur.id,
      tags: cur.tags,
      // With no `:CREATED:`, the time its id holds (EA12c).
      createdAt: cur.createdAt ?? (cur.id === null ? null : createdOfId(cur.id)),
      updatedAt: cur.updatedAt,
      aliases: cur.aliases,
      properties: cur.properties,
      propType: cur.propType,
      propMulti: cur.propMulti,
      propValuesMode: cur.propValuesMode,
      propSuggest: cur.propSuggest,
      propDefault: cur.propDefault,
      propSetBy: cur.propSetBy,
      propInverse: cur.propInverse,
      propPartOf: cur.propPartOf,
      propFromParent: cur.propFromParent,
      propInverseFor: cur.propInverseFor,
      propPartOfFor: cur.propPartOfFor,
      requiredIds: cur.requiredIds,
      hiddenKeys: cur.hiddenKeys,
      templateDeleted: cur.templateDeleted,
      kind: cur.kind,
      queryJson: cur.queryJson,
      trailFrom: cur.trailFrom,
      trailTo: cur.trailTo,
      viewSort: cur.viewSort,
      viewGroup: cur.viewGroup,
      viewFilter: cur.viewFilter,
      viewWhere: cur.viewWhere,
      viewShow: cur.viewShow,
      templateTag: cur.templateTag,
      templateSourceId: cur.templateSourceId,
      color: cur.color,
      extends: cur.extends,
      tagChildren: cur.tagChildren,
      tagTask: cur.tagTask,
      tagClippings: cur.tagClippings,
      note: normalizeNote(noteLines.join('\n')),
      task: cur.task,
      closedAt: cur.closedAt,
      planning: cur.planning,
      lastRepeat: cur.lastRepeat,
      trashedAt: cur.trashedAt,
      trashedFrom: cur.trashedFrom,
    })
  }

  for (const line of rustLines(content)) {
    const t = trimEnd(line)

    // Inside a code block's source block, every line is code until
    // `#+end_src`, written as typed: no drawer, no planning line, no note.
    // A heading still ends it, as it ends any block in Org: the writer's
    // comma escape keeps a line of code from reading as one.
    if (hasBlock && cur.srcIndent !== null && !isHeading(t)) {
      if (isSrcEnd(t)) cur.srcIndent = null
      else cur.codeLines.push(readSrcLine(line, cur.srcIndent))
      continue
    }
    // Inside a quote block's quote block (MD2), every line is the passage
    // until `#+end_quote`; a heading still ends it.
    if (hasBlock && cur.quoteOpen && !isHeading(t)) {
      if (isQuoteEnd(t)) cur.quoteOpen = false
      else cur.quoteLines.push(t)
      continue
    }

    if (t.startsWith('*')) {
      let stars = 0
      while (stars < t.length && t[stars] === '*') stars++
      // A line of only stars is a valid heading with empty content.
      if (stars === t.length || t[stars] === ' ') {
        // Blocks are emitted on the NEXT heading, so each owns the drawer
        // lines that followed its own heading. Emitting on the heading itself
        // would shift every block's drawer by one.
        if (hasBlock) push()

        const { content: headingContent, task, tags } = readHeadingLine(line.slice(stars))
        cur = emptyAccum()
        cur.level = stars
        cur.content = headingContent
        cur.tags = tags
        cur.task = task
        inProps = false
        hasBlock = true
        continue
      }
    }

    // Org's planning line (O8b): only directly under the heading, indented
    // or not. Anywhere else it is note text.
    if (hasBlock && cur.bodyLines === 0) {
      const planning = parsePlanning(trimStart(t), zone)
      if (planning !== null) {
        cur.closedAt = planning.closedAt
        cur.planning = planning.planning
        cur.planningRead = true
        cur.bodyLines += 1
        continue
      }
    }
    // Where the drawer goes: right under the heading, or its planning line.
    const underHeading = hasBlock && cur.bodyLines === (cur.planningRead ? 1 : 0)
    if (hasBlock) cur.bodyLines += 1
    // A drawer line, read without the indent Emacs gives it.
    const d = trimStart(t)

    // A drawer at column zero opens anywhere, as it always has; an indented
    // one only right under the heading (Emacs's `org-adapt-indentation`).
    // Anywhere else an indented `:PROPERTIES:` is note text.
    if (t === ':PROPERTIES:' || (underHeading && d === ':PROPERTIES:')) {
      inProps = true
    } else if (inProps && d === ':END:') {
      // Only the property drawer's `:END:`. Any other, a `:LOGBOOK:`
      // drawer's say, is note text, and the drawer stays whole there.
      inProps = false
    } else if (inProps) {
      // The chain reads the line without its indent.
      const t = d
      // Ordered prefix chain — first match wins. The order matters:
      // ":TEMPLATE_SOURCE:" must not be routed into ":TEMPLATE_TAG:".
      if (t.startsWith(':ID:')) {
        cur.id = t.slice(':ID:'.length).trim()
      } else if (t.startsWith(':CREATED:')) {
        cur.createdAt = parseCreatedValue(t.slice(':CREATED:'.length), zone)
      } else if (t.startsWith(':UPDATED:')) {
        cur.updatedAt = parseCreatedValue(t.slice(':UPDATED:'.length), zone)
      } else if (t.startsWith(':LAST_REPEAT:')) {
        // When a repeating task was last done (DT3), as Emacs writes it.
        cur.lastRepeat = parseOrgLocalTimestamp(t.slice(':LAST_REPEAT:'.length), zone)
      } else if (t.startsWith(':TRASHED:')) {
        // When it went to the trash, in the trash file (EA4).
        cur.trashedAt = parseCreatedValue(t.slice(':TRASHED:'.length), zone)
      } else if (t.startsWith(':TRASHED_FROM:') || t.startsWith(':TRASHED_FROM+:')) {
        // A place it held, the trash file's too.
        cur.trashedFrom.push(t.slice(t.indexOf(':', 1) + 1).trim())
      } else if (t.startsWith(':ALIASES:')) {
        // The node's other names (docs/plans/other-names.md).
        cur.aliases = parseAliases(t.slice(':ALIASES:'.length))
      } else if (t.startsWith(':TYPE:')) {
        cur.propType = t.slice(':TYPE:'.length).trim()
      } else if (t.startsWith(':MULTI:')) {
        // Strict equality with the literal "true": absent means true (applied
        // by the caller), but any other value means false.
        cur.propMulti = t.slice(':MULTI:'.length).trim() === 'true'
      } else if (t.startsWith(':VALUES:')) {
        cur.propValuesMode = emptyToNull(t.slice(':VALUES:'.length))
      } else if (t.startsWith(':SUGGEST:')) {
        // Mirror of :MULTI:, with the opposite default. Absent means true
        // (applied by the caller); anything that is not the literal "false"
        // is true, so a typo leaves the suggestions on.
        cur.propSuggest = t.slice(':SUGGEST:'.length).trim() !== 'false'
      } else if (t.startsWith(':SET_BY:')) {
        // The system variable a definition shows live
        // (docs/plans/system-variables.md).
        cur.propSetBy = emptyToNull(t.slice(':SET_BY:'.length))
      } else if (t.startsWith(':DEFAULT:')) {
        // A definition's default (FD4), as written.
        cur.propDefault = emptyToNull(t.slice(':DEFAULT:'.length))
      } else if (t.startsWith(':INVERSE:')) {
        // The name its values' nodes list the holders under.
        cur.propInverse = emptyToNull(t.slice(':INVERSE:'.length))
      } else if (t.startsWith(':PART_OF:')) {
        // A holder is part of its value (docs/plans/part-of-and-inverse.md).
        cur.propPartOf = t.slice(':PART_OF:'.length).trim() === 't'
      } else if (t.startsWith(':FROM_PARENT:')) {
        // An empty value takes the row above's (docs/plans/field-from-parent.md).
        cur.propFromParent = t.slice(':FROM_PARENT:'.length).trim() === 't'
      } else if (t.startsWith(':INVERSE_FOR:')) {
        // A heading per tag that differs from the field's (docs/plans/inverse-by-tag.md).
        cur.propInverseFor = parseInverseFor(t.slice(':INVERSE_FOR:'.length))
      } else if (t.startsWith(':PART_OF_FOR:')) {
        cur.propPartOfFor = parsePartOfFor(t.slice(':PART_OF_FOR:'.length))
      } else if (t.startsWith(':REQUIRED:')) {
        // Whitespace-separated drawer keys, on the Fields container. `required` is per-TAG, so the
        // container is its natural scope.
        cur.requiredIds = t
          .slice(':REQUIRED:'.length)
          .trim()
          .split(/\s+/u)
          .filter(x => x.length > 0)
      } else if (t.startsWith(':HIDDEN:')) {
        // The tag fields taken off this block, by their drawer keys
        // (docs/plans/p3-tag-changes-without-a-row-per-block.md).
        cur.hiddenKeys = t
          .slice(':HIDDEN:'.length)
          .trim()
          .split(/\s+/u)
          .filter(x => x.length > 0)
      } else if (t.startsWith(':TEMPLATE_DELETED:')) {
        // The Template rows taken out of this block, as links to them
        // (docs/plans/template-rows-you-delete.md).
        cur.templateDeleted = [...t.slice(':TEMPLATE_DELETED:'.length).matchAll(/\[\[id:([^\]\s]+)\]/gu)].map(m => present(m[1]))
      } else if (t.startsWith(':KIND:')) {
        cur.kind = emptyToNull(t.slice(':KIND:'.length))
      } else if (t.startsWith(':NOTER_PAGE:')) {
        // A clipping's place (MD2), as written; `noterPage` reads it.
        cur.clipPlace = emptyToNull(t.slice(':NOTER_PAGE:'.length))
      } else if (t.startsWith(':NOTER_DOCUMENT:')) {
        // The PDF a clipping came from, or an org-noter root's document (MD2b).
        cur.clipDocument = emptyToNull(t.slice(':NOTER_DOCUMENT:'.length))
      } else if (t.startsWith(':ORIGIN:')) {
        // Where it came from (docs/plans/mcp-and-api.md), as written.
        cur.origin = emptyToNull(t.slice(':ORIGIN:'.length))
      } else if (t.startsWith(':CHANGED_BY:')) {
        cur.changedBy = emptyToNull(t.slice(':CHANGED_BY:'.length))
      } else if (t.startsWith(':MADE_AT:')) {
        // Where it was made (docs/plans/where-made.md): a link to its place.
        cur.madeAt = emptyToNull(t.slice(':MADE_AT:'.length))
      } else if (t.startsWith(':GEO:')) {
        cur.geo = emptyToNull(t.slice(':GEO:'.length))
      } else if (t.startsWith(':RADIUS:')) {
        cur.radius = emptyToNull(t.slice(':RADIUS:'.length))
      } else if (t.startsWith(':QUIET:')) {
        cur.quiet = t.slice(':QUIET:'.length).trim() === 't'
      } else if (t.startsWith(':ALEPH_ROLE:')) {
        // What Aleph uses a tag or a field for (rule 12), as written.
        cur.role = emptyToNull(t.slice(':ALEPH_ROLE:'.length))
      } else if (t.startsWith(':QUERY:')) {
        cur.queryJson = emptyToNull(t.slice(':QUERY:'.length))
      } else if (t.startsWith(':FROM:')) {
        // A trail's question (TQ3), as written; the load reads its link.
        cur.trailFrom = emptyToNull(t.slice(':FROM:'.length))
      } else if (t.startsWith(':TO:')) {
        cur.trailTo = emptyToNull(t.slice(':TO:'.length))
      } else if (t.startsWith(':SORT:')) {
        // A list's view (V1), as written; the load reads it.
        cur.viewSort = emptyToNull(t.slice(':SORT:'.length))
      } else if (t.startsWith(':GROUP:')) {
        cur.viewGroup = emptyToNull(t.slice(':GROUP:'.length))
      } else if (t.startsWith(':FILTER:')) {
        cur.viewFilter = emptyToNull(t.slice(':FILTER:'.length))
      } else if (t.startsWith(':FILTER_QUERY:')) {
        cur.viewWhere = emptyToNull(t.slice(':FILTER_QUERY:'.length))
      } else if (t.startsWith(':SHOW:')) {
        cur.viewShow = emptyToNull(t.slice(':SHOW:'.length))
      } else if (t.startsWith(':TEMPLATE_TAG:')) {
        cur.templateTag = emptyToNull(t.slice(':TEMPLATE_TAG:'.length))
      } else if (t.startsWith(':TEMPLATE_SOURCE:')) {
        cur.templateSourceId = emptyToNull(t.slice(':TEMPLATE_SOURCE:'.length))
      } else if (t.startsWith(':PROPERTY:')) {
        // A property heading's definition (docs/plans/fields-as-rows.md).
        cur.propertyOf = emptyToNull(t.slice(':PROPERTY:'.length))
      } else if (t.startsWith(':COLOR:')) {
        // A tag block's colour (docs/plans/tag-colours.md). Reserved, so it
        // needs its own arm: the generic branch below drops a reserved key
        // it has no arm for.
        cur.color = emptyToNull(t.slice(':COLOR:'.length))
      } else if (t.startsWith(':CLIPPINGS:')) {
        // A tag block's "New clippings" setting (Settings › PDFs).
        cur.tagClippings = t.slice(':CLIPPINGS:'.length).trim() === 'on'
      } else if (/^:TASK(_FIELD|_DONE|_TODO)?:/u.test(t)) {
        // A tag block's task setting (docs/plans/t9-tag-driven-tasks.md).
        const key = t.slice(1, t.indexOf(':', 1))
        const value = emptyToNull(t.slice(key.length + 2))
        const task = (cur.tagTask ??= { mode: null, field: null, done: null, todo: null })
        if (key === 'TASK') task.mode = value
        else if (key === 'TASK_FIELD') task.field = value
        else if (key === 'TASK_DONE') task.done = value
        else task.todo = value
      } else if (t.startsWith(':CHILDREN:')) {
        // The tag a tag block's new children take (Properties & tags).
        cur.tagChildren = emptyToNull(t.slice(':CHILDREN:'.length).trim().split(/\s+/u)[0] ?? '')
      } else if (t.startsWith(':EXTENDS:')) {
        // The tags a tag block extends (docs/plans/t7-tag-inheritance.md).
        cur.extends = t
          .slice(':EXTENDS:'.length)
          .trim()
          .split(/\s+/u)
          .filter(x => x.length > 0)
      } else if (t.startsWith(':')) {
        const rest = t.slice(1)
        const colon = rest.indexOf(':')
        if (colon !== -1) {
          // `:key+:` adds a value to `key`, as in Org: Aleph writes a
          // field's later values that way. A plain repeat, as typed in
          // Emacs, is another value too.
          const written = rest.slice(0, colon)
          const key = written.endsWith('+') ? written.slice(0, -1) : written
          const value = rest.slice(colon + 1).trim()
          if (key.length > 0 && !RESERVED_KEYS.includes(key)) {
            cur.properties.push([key, value])
          }
        }
      }
      // A line with no second ':' is dropped, as is anything not starting
      // with ':'.
    } else if (hasBlock) {
      // A code heading's first source block is its code (C3).
      const begin = cur.kind === CODE_KIND && !cur.srcRead ? readSrcBegin(t) : null
      if (begin !== null) {
        cur.srcIndent = begin.indent
        cur.srcRead = true
        cur.codeHeader = begin.header
        continue
      }
      // A quote heading's first quote block is its passage (MD2).
      if (cur.kind === QUOTE_KIND && !cur.quoteRead && isQuoteBegin(t)) {
        cur.quoteOpen = true
        cur.quoteRead = true
        continue
      }
      // Anything else under a heading is its note (O6). Lines before the
      // first heading belong to no block and are dropped.
      cur.noteLines.push(unescapeNoteLine(t))
    }
  }

  if (hasBlock) push()
  return blocks
}

/**
 * `parse` in pieces (EA15b part 4b, step 7b): the text cut at heading
 * starts (`scanHeadings`, the writer's cut), a piece closed at the first
 * heading `chars` or more past its own start, the text before the first
 * heading in the first piece. Each piece's lines are parsed alone and its
 * blocks appended, with a `yield` after each, so a caller can end its task
 * between them. The parser reads a heading from its own lines alone; the
 * Properties outlines are folded once, at the end, since an outline may
 * straddle two pieces (docs/plans/fields-as-rows.md). So the blocks are
 * `parse`'s.
 */
export function* parseInChunks(content: string, zone: string, chars = 1 << 20): Generator<void, OrgBlock[], void> {
  const starts = scanHeadings(content).starts
  const blocks: OrgBlock[] = []
  let from = 0
  for (const at of starts) {
    if (at - from < chars) continue
    for (const b of parseLines(content.slice(from, at), zone)) blocks.push(b)
    from = at
    yield
  }
  for (const b of parseLines(content.slice(from), zone)) blocks.push(b)
  yield
  return foldPropertiesOutlines(blocks)
}
