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

import { parseHeadingTags } from './heading-tags.js'
import { parseTaskKeyword } from './task-keyword.js'
import { normalizeNote, unescapeNoteLine } from './note.js'
import { parseCreatedValue, parseOrgLocalTimestamp } from './timestamp.js'
import { RESERVED_KEYS, type OrgBlock } from './types.js'
import type { TaskState } from '@aleph/shared'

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

interface Accum {
  level: number
  content: string
  id: string | null
  tags: string[]
  createdAt: number | null
  properties: Array<[string, string]>
  schemaKeys: string[]
  schemaIds: string[]
  propType: string | null
  propMulti: boolean | null
  propValuesMode: string | null
  propSuggest: boolean | null
  requiredIds: string[]
  kind: string | null
  queryJson: string | null
  templateTag: string | null
  templateSourceId: string | null
  noteLines: string[]
  task: TaskState | null
  closedAt: number | null
  /** Lines read since the heading, to spot a planning line right under it. */
  bodyLines: number
}

function emptyAccum(): Accum {
  return {
    level: 0,
    content: '',
    id: null,
    tags: [],
    createdAt: null,
    properties: [],
    schemaKeys: [],
    schemaIds: [],
    propType: null,
    propMulti: null,
    propValuesMode: null,
    propSuggest: null,
    requiredIds: [],
    kind: null,
    queryJson: null,
    templateTag: null,
    templateSourceId: null,
    noteLines: [],
    task: null,
    closedAt: null,
    bodyLines: 0,
  }
}

/** `:KIND:`-style fields coerce the empty string to null. */
function emptyToNull(v: string): string | null {
  const s = v.trim()
  return s === '' ? null : s
}

export function parse(content: string): OrgBlock[] {
  const blocks: OrgBlock[] = []
  let cur = emptyAccum()
  let inProps = false
  let hasBlock = false

  const push = (): void => {
    blocks.push({
      level: cur.level,
      content: cur.content,
      id: cur.id,
      tags: cur.tags,
      createdAt: cur.createdAt,
      properties: cur.properties,
      schemaKeys: cur.schemaKeys,
      schemaIds: cur.schemaIds,
      propType: cur.propType,
      propMulti: cur.propMulti,
      propValuesMode: cur.propValuesMode,
      propSuggest: cur.propSuggest,
      requiredIds: cur.requiredIds,
      kind: cur.kind,
      queryJson: cur.queryJson,
      templateTag: cur.templateTag,
      templateSourceId: cur.templateSourceId,
      note: normalizeNote(cur.noteLines.join('\n')),
      task: cur.task,
      closedAt: cur.closedAt,
    })
  }

  for (const line of rustLines(content)) {
    const t = trimEnd(line)

    if (t.startsWith('*')) {
      let stars = 0
      while (stars < t.length && t[stars] === '*') stars++
      // A line of only stars is a valid heading with empty content.
      if (stars === t.length || t[stars] === ' ') {
        // Blocks are emitted on the NEXT heading, so each owns the drawer
        // lines that followed its own heading. Emitting on the heading itself
        // would shift every block's drawer by one.
        if (hasBlock) push()

        const raw = trimStart(t.slice(stars))
        const { content: headingText, tags } = parseHeadingTags(raw)
        // The task keyword comes first on the heading, before its text (O8).
        const { task, content: headingContent } = parseTaskKeyword(headingText)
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

    // A task's `CLOSED: [...]` line (O8b) is Org's planning line: only
    // directly under the heading. Anywhere else, or with more on the line
    // (SCHEDULED, DEADLINE), it is note text as before.
    if (hasBlock && cur.bodyLines === 0 && t.startsWith('CLOSED: ')) {
      const closedAt = parseOrgLocalTimestamp(t.slice('CLOSED: '.length))
      if (closedAt !== null) {
        cur.closedAt = closedAt
        cur.bodyLines += 1
        continue
      }
    }
    if (hasBlock) cur.bodyLines += 1

    // Exact equality on the trimmed-right line: an indented ":PROPERTIES:"
    // never opens a drawer. Matching Rust here is what keeps round-trips
    // stable, since the writer never indents.
    if (t === ':PROPERTIES:') {
      inProps = true
    } else if (t === ':END:') {
      inProps = false
    } else if (inProps) {
      // Ordered prefix chain — first match wins. The order matters:
      // ":TEMPLATE_SOURCE:" must not be routed into ":TEMPLATE_TAG:".
      if (t.startsWith(':ID:')) {
        cur.id = t.slice(':ID:'.length).trim()
      } else if (t.startsWith(':CREATED:')) {
        cur.createdAt = parseCreatedValue(t.slice(':CREATED:'.length))
      } else if (t.startsWith(':SCHEMA_KEYS:')) {
        cur.schemaKeys = t
          .slice(':SCHEMA_KEYS:'.length)
          .trim()
          .split(',')
          .map(k => k.trim())
          .filter(k => k.length > 0)
      } else if (t.startsWith(':SCHEMA:')) {
        cur.schemaIds = t
          .slice(':SCHEMA:'.length)
          .trim()
          .split(/\s+/u)
          .filter(s => s.length > 0)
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
      } else if (t.startsWith(':REQUIRED:')) {
        // Same shape as :SCHEMA: — whitespace-separated definition ids, on
        // the Fields container. `required` is per-TAG, so the container is
        // its natural scope.
        cur.requiredIds = t
          .slice(':REQUIRED:'.length)
          .trim()
          .split(/\s+/u)
          .filter(x => x.length > 0)
      } else if (t.startsWith(':KIND:')) {
        cur.kind = emptyToNull(t.slice(':KIND:'.length))
      } else if (t.startsWith(':QUERY:')) {
        cur.queryJson = emptyToNull(t.slice(':QUERY:'.length))
      } else if (t.startsWith(':TEMPLATE_TAG:')) {
        cur.templateTag = emptyToNull(t.slice(':TEMPLATE_TAG:'.length))
      } else if (t.startsWith(':TEMPLATE_SOURCE:')) {
        cur.templateSourceId = emptyToNull(t.slice(':TEMPLATE_SOURCE:'.length))
      } else if (t.startsWith(':')) {
        const rest = t.slice(1)
        const colon = rest.indexOf(':')
        if (colon !== -1) {
          const key = rest.slice(0, colon)
          const value = rest.slice(colon + 1).trim()
          if (key.length > 0 && !RESERVED_KEYS.includes(key)) {
            cur.properties.push([key, value])
          }
        }
      }
      // A line with no second ':' is dropped, as is anything not starting
      // with ':'.
    } else if (hasBlock) {
      // Anything else under a heading is its note (O6). Lines before the
      // first heading belong to no block and are dropped.
      cur.noteLines.push(unescapeNoteLine(t))
    }
  }

  if (hasBlock) push()
  return blocks
}
