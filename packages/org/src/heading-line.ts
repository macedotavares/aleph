// A heading's line after its stars, as the writer writes it and a load
// reads it (`serialize.ts`, `parse.ts`): its task keyword, its text on one
// line, and its tags after exactly two spaces. A text the line can't hold
// as it is (its first spaces, a leading keyword, a closing colon run) reads
// back otherwise: `headingAsLoaded` says how, for a copy made at the key
// (docs/plans/every-paste-at-the-key.md).

import type { TaskState } from '@aleph/shared'
import { parseHeadingTags } from './heading-tags.js'
import { parseSolePlacementHeading } from './links.js'
import { parseTaskKeyword, taskKeywordPrefix } from './task-keyword.js'

/** The line after the stars, as the writer writes it, without its line break. */
export function headingLine(text: string, task: TaskState | null | undefined, tags: readonly string[] | undefined): string {
  // EXACTLY two spaces before the tags. The reader takes one too, as Org
  // does, but consumes exactly two when it finds them, so content ending in
  // a space comes back. The single space after the stars is unconditional:
  // empty content emits a trailing space.
  const tagSuffix = tags !== undefined && tags.length > 0 ? `  :${tags.join(':')}:` : ''
  // A load drops the spaces that start a line's text, so the writer drops
  // them too: a row's text starting with a space (a split at a space leaves
  // one) is the same row in the file as it is after a load (#1690). After a
  // task keyword they stay, as the reader keeps them there.
  const prefix = taskKeywordPrefix(task)
  return ` ${prefix}${prefix === '' ? text.replace(/^\s+/u, '') : text}${tagSuffix}`
}

/** The text, keyword and tags a load reads from the line after a heading's stars. */
export function readHeadingLine(afterStars: string): { content: string; task: TaskState | null; tags: string[] } {
  // The tags come off before the space after the stars does: on a heading
  // with no text (`***   :tag:`, a tagged code block's), that space is the
  // first of the two before the tags. The line is read whole, so a
  // heading's last spaces are its text's, as the writer wrote them
  // (2026-11-14): a row saved ending in a space loads so.
  const { content: tagless, tags } = parseHeadingTags(afterStars)
  // The task keyword comes first on the heading, before its text (O8).
  const { task, content } = parseTaskKeyword(tagless.replace(/^\s+/u, ''))
  // A heading that is one link and spaces loads as the link alone, as a
  // save stores it (`updateBlock`). Any other heading keeps its last spaces.
  return { content: content !== content.trim() && parseSolePlacementHeading(content) !== null ? content.trim() : content, task, tags }
}

/** A row's text, box and tags as a load of the line the writer writes for them reads them back. */
export function headingAsLoaded(content: string, task: TaskState | null, tags: readonly string[]): { content: string; task: TaskState | null; tags: string[] } {
  return readHeadingLine(headingLine(content.replaceAll('\n', ' '), task, tags))
}
