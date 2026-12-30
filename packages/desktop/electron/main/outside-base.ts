// The version an edit made outside Aleph started from (backlog #1855, docs/plans/outside-edit-merge.md). A file's
// written mark names the version Aleph wrote; one whose mark no longer names its text was edited outside Aleph, and
// when the mark names another version than the one the index records, the edit began on an older version. Such a
// file is merged three ways, its base that version read from History, so the rows Aleph added since stay. The
// reload, the rebuild, the open and the close pick their bases here, so the rule is written once.
import { linesBeforeHeadings } from '@aleph/org'
import type { OutsideMark } from './org-file-state.js'
import type { FileMark } from './workspace-folder.js'

/**
 * The files of `marks` edited outside Aleph on another version than the one
 * the index records, each with the blob of its base: the version its mark
 * names, or, when the mark is the one the file last came in with from outside
 * (`last`), that outside save's blob, since an editor saving again from its
 * buffer started from its own first save. A file the index records no write
 * of, or whose base is the recorded version, reads as any outside edit.
 */
export function staleBases(
  marks: ReadonlyMap<string, FileMark>,
  records: ReadonlyMap<string, { blob: string }>,
  last: (path: string) => OutsideMark | undefined,
): Map<string, string> {
  const out = new Map<string, string>()
  for (const [path, mark] of marks) {
    const record = records.get(path)
    if (record === undefined || mark.valid || mark.base === null) continue
    const before = last(path)
    const base = before?.mark === mark.base ? before.blob : mark.base
    if (base !== record.blob) out.set(path, base)
  }
  return out
}

/**
 * A merge's base texts: `held` (what Aleph last wrote), with each stale file's
 * text that version's, read by `textOf`. One History doesn't hold takes the
 * lines before its first heading, from Aleph's text (`ours`), so the merge
 * removes no row of either side; its path is in `missing`.
 */
export function mergeBases(
  held: ReadonlyMap<string, string>,
  ours: ReadonlyMap<string, string>,
  stale: ReadonlyMap<string, string>,
  textOf: (blob: string) => string | null,
): { texts: Map<string, string>; missing: string[] } {
  const texts = new Map(held)
  const missing: string[] = []
  for (const [path, blob] of stale) {
    const text = textOf(blob)
    if (text !== null) {
      texts.set(path, text)
      continue
    }
    texts.set(path, linesBeforeHeadings(ours.get(path) ?? held.get(path) ?? ''))
    missing.push(path)
  }
  return { texts, missing }
}

/** The mark each file came in with from outside Aleph: one entry per file whose mark is present and no longer names its text. */
export function outsideMarksOf(files: Iterable<readonly [string, { mark: FileMark; blob: string } | null]>): Map<string, OutsideMark> {
  const out = new Map<string, OutsideMark>()
  for (const [path, file] of files) {
    if (file === null || file.mark.valid || file.mark.base === null) continue
    out.set(path, { mark: file.mark.base, blob: file.blob })
  }
  return out
}
