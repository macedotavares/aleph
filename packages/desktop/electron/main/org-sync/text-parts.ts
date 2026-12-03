// A file's text as its parts, in order, never joined (E107,
// docs/efficiency-audit.md; docs/engine.md, A rename's catch-up). A Library
// month a rename's catch-up rendered by its pages lands from the spans of
// the text the writer holds between those pages, and the pages: its save
// writes them a chunk at a time (`../parts-file.ts`, the save thread), so a
// landing makes no copy of the month, whatever its size. At a million blocks
// a month of 164 M characters was joined into a new string at each landing,
// its whole text sent to the save thread in one message and kept for History
// until the catch-up's end: the thread's copy ran the heap cage the main
// thread and its workers share out of memory
// (macedotavares/aleph-backlog#1304).

/** The most UTF-16 units a chunk of the parts holds: 1 Mi, at most 3 MiB once encoded. */
export const PART_CHUNK = 1 << 20

/** The first unit of a surrogate pair: a chunk never ends on one, so no character is cut in two. */
const isHighSurrogate = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdbff

export class TextParts {
  /** `parts`, in order: slices of the text held and the pages rendered since, each as it is. */
  constructor(readonly parts: readonly string[]) {}

  /** Its length in UTF-16 units, as a joined text's. */
  get length(): number {
    let length = 0
    for (const part of this.parts) length += part.length
    return length
  }

  /**
   * The parts in chunks of at most `max` units, each a slice of one part:
   * a chunk never ends between the two halves of a surrogate pair, so each
   * encodes alone to the bytes the joined text holds there.
   */
  *chunks(max = PART_CHUNK): Generator<string> {
    for (const part of this.parts) {
      let at = 0
      while (at < part.length) {
        let end = Math.min(part.length, at + max)
        if (end < part.length && isHighSurrogate(part.charCodeAt(end - 1))) end--
        yield part.slice(at, end)
        at = end
      }
    }
  }

  /** The parts joined: for a check or a test, never a save (E107). */
  toString(): string {
    return this.parts.join('')
  }
}

/** A file's text as a render gives it: whole, or as its parts (`TextParts`). */
export type OrgText = string | TextParts

/** The ids of the headings a file's text holds: its `:ID:` lines, read part by part (a line never spans two). */
export function idsIn(text: OrgText): Set<string> {
  const ids = new Set<string>()
  for (const part of typeof text === 'string' ? [text] : text.parts) {
    for (const m of part.matchAll(/^:ID: (?<id>\S+)$/gmu)) if (m.groups?.['id'] !== undefined) ids.add(m.groups['id'])
  }
  return ids
}
