// Linking a mention: a node made from an @-mention, and an unlinked mention
// of a node made a link where its name stands as a whole word
// (docs/plans/split-blocks.md, seam 4).

import { pluckGet, rawAll } from './sql-rows.js'
import { newBlockId, formatOrgLink, linkSpans, type BlockWithPlacement, type Block, type ContentKind, present } from '@aleph/shared'
import { nodeNames } from './node-names.js'
import { nowMs, AppError, type Ctx } from './context.js'
import { resolveCanonicalTarget } from './canonical.js'
import { fileInLibrary } from './library-filing.js'

/**
 * A node made from an @-mention ("Create …"): a link target with no place of
 * its own, filed in the Library, where the rule keeps it while something
 * links to it (./library-filing.ts).
 */
export function createLinkTarget(ctx: Ctx, content: string): BlockWithPlacement {
  const { db } = ctx
  const now = nowMs()
  const id = newBlockId(now)
  db.prepare('INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)').run(id, content, now, now)
  const placement = fileInLibrary(db, id)
  ctx.requestOrgSync()
  return {
    block: { id, content, type: null, kind: null, createdAt: now, updatedAt: now },
    placement,
    placementCount: 1,
    propValueRefCount: 0,
    referenceCount: 1,
    tags: [],
    ancestors: [],
  }
}

/**
 * Link the first whole-word, case-insensitive occurrence of any of the
 * target's names in `sourceBlockId`'s content: its text, or one of its
 * other names (docs/plans/other-names.md), the longer where two start at one
 * place. The link is labelled with the words as written. Spans inside a
 * link or an address (`linkSpans`) are skipped, so the operation is
 * idempotent against repeat clicks and never breaks an address. Returns the updated block.
 */
export function linkUnlinkedMention(ctx: Ctx, sourceBlockId: string, targetBlockId: string): Block {
  const { db } = ctx
  const now = nowMs()

  const content = pluckGet<string>(db, 'SELECT content FROM blocks WHERE id = ?', sourceBlockId)
  if (content === undefined) {
    throw AppError.notFound(sourceBlockId)
  }

  // The reference section lists a rendering per row, so the id arriving here
  // can be a wrapper. Link the identity behind it.
  const target = resolveCanonicalTarget(db, targetBlockId)
  if (target === sourceBlockId) {
    throw AppError.invalidInput('a block cannot link to itself')
  }

  let first: { start: number; end: number } | null = null
  for (const name of nodeNames(db, target)) {
    const at = findFirstWholeWord(content, name)
    if (at === null) continue
    if (first === null || at.start < first.start || (at.start === first.start && at.end > first.end)) first = at
  }
  if (first === null) {
    throw AppError.invalidInput('no unlinked mention found in source block')
  }
  const newContent = spliceLink(content, first, target)

  db.prepare('UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?').run(newContent, now, sourceBlockId)

  const row = rawAll(db, 'SELECT id, content, type, created_at, updated_at, kind FROM blocks WHERE id = ?', sourceBlockId)[0]
  if (row === undefined) {
    throw AppError.notFound(sourceBlockId)
  }
  const block: Block = {
    id: row[0] as string,
    content: row[1] as string,
    type: row[2] as ContentKind | null,
    kind: row[5] as Block['kind'],
    createdAt: row[3] as number,
    updatedAt: row[4] as number,
  }

  ctx.requestOrgSync()
  return block
}

// Rust's `char::is_alphanumeric` is `is_alphabetic() || is_numeric()`, i.e.
// the Alphabetic derived property plus the numeric general categories.
const ALPHANUMERIC = /[\p{Alphabetic}\p{Nd}\p{Nl}\p{No}]/u

/** The code point starting at `idx`, or null when `idx` is past the end. */
function charAt(s: string, idx: number): string | null {
  if (idx >= s.length) return null
  const cp = s.codePointAt(idx)
  return cp === undefined ? null : String.fromCodePoint(cp)
}

/** The code point ending just before `idx`, or null at the start of the string. */
function charBefore(s: string, idx: number): string | null {
  if (idx === 0) return null
  const prev = s.charCodeAt(idx - 1)
  // A trailing surrogate means the character actually starts one unit earlier.
  if (prev >= 0xdc00 && prev <= 0xdfff && idx >= 2) {
    const lead = s.charCodeAt(idx - 2)
    if (lead >= 0xd800 && lead <= 0xdbff) {
      return s.slice(idx - 2, idx)
    }
  }
  return s[idx - 1] ?? null
}

/**
 * Is `idx` a character boundary? The Rust asked this of byte offsets; the
 * JS analogue is "not the trailing half of a surrogate pair".
 */
function isCharBoundary(s: string, idx: number): boolean {
  if (idx <= 0 || idx >= s.length) return true
  const unit = s.charCodeAt(idx)
  return !(unit >= 0xdc00 && unit <= 0xdfff)
}

/**
 * Find the first whole-word, case-insensitive occurrence of `label` in
 * `content` that is not inside a link or an address, and replace
 * it with `[[id:<targetId>][<matched>]]`. The matched casing from the
 * source is preserved as the link label so the visible text doesn't
 * shift. Returns null if no unlinked occurrence exists.
 *
 * Scanning walks code points (not code units) for the same reason the Rust
 * walked `char_indices` rather than raw bytes: a candidate must never start
 * or end inside a character, or "não" and friends would match spuriously.
 */
export function spliceFirstWholeWord(content: string, label: string, targetId: string): string | null {
  const at = findFirstWholeWord(content, label)
  return at === null ? null : spliceLink(content, at, targetId)
}

/** `content` with the span `at` made a link to `targetId`, labelled as written. */
function spliceLink(content: string, at: { start: number; end: number }, targetId: string): string {
  return `${content.slice(0, at.start)}${formatOrgLink(targetId, content.slice(at.start, at.end))}${content.slice(at.end)}`
}

/** Where `spliceFirstWholeWord` would link `label` in `content`, or null. */
function findFirstWholeWord(content: string, label: string): { start: number; end: number } | null {
  if (label === '') {
    return null
  }
  const labelLower = label.toLowerCase()
  const lower = content.toLowerCase()
  const n = labelLower.length
  const total = lower.length

  // A name inside an address or a link is no mention to link (`linkSpans`).
  const spans = linkSpans(content)
  let span = 0

  // Iterate at character boundaries only.
  for (let i = 0; i < content.length; ) {
    const cp = content.codePointAt(i)
    const step = cp !== undefined && cp > 0xffff ? 2 : 1
    const advance = (): void => {
      i += step
    }

    if (i + n > total) {
      break
    }
    while (span < spans.length && present(spans[span])[1] <= i) span++
    if (span < spans.length && present(spans[span])[0] <= i) {
      i = present(spans[span])[1]
      continue
    }
    // Whole-word boundary check + case-insensitive match.
    const end = i + n
    // `end` must land on a character boundary in `lower` before we can
    // slice or compare. `lower` and `content` share offsets only when
    // lowercasing preserves length, so slice from `lower` and inspect
    // word boundaries in `content` (whose boundaries match `i`).
    if (!isCharBoundary(lower, end)) {
      advance()
      continue
    }
    if (lower.slice(i, end) !== labelLower) {
      advance()
      continue
    }
    const before = charBefore(content, i)
    const beforeOk = before === null ? true : !ALPHANUMERIC.test(before)
    const after = charAt(content, end)
    const afterOk = after === null ? true : !ALPHANUMERIC.test(after)
    if (!beforeOk || !afterOk) {
      advance()
      continue
    }
    return { start: i, end }
  }
  return null
}
