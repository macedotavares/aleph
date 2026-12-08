// A reload's parts of a file (split of reload.ts, docs/plans/split-reload.md, seam 2): which files are never read in part, and how the changed files
// of a reload by file are cut down to the headings that differ and the ones above them (EA15b part 4, `@aleph/org`'s `readInPart`), a list that
// changed at one end by its window (part 4c).
//
// In part (EA15b part 4, docs/plans/ea15-the-budgets.md): each changed file
// is cut down to the headings that differ and the ones above them
// (`textsInPart`, `@aleph/org`'s `readInPart`). A heading kept with children
// left out is `ajar`: the comparison holds it to be one heading under one
// parent in both texts and writes no list of it. Where it would read what a
// part leaves out (a heading the index holds there, a place of a block
// placed again, a text linking a stub, a row a trash entry names), it asks
// for the file, which is read whole from then on.
//
// By window (EA15b part 4c): a list whose children changed at one end is
// read without the alike children at its start and its end, but for the
// neighbour on each side (`windowed`). It is written between those two, as
// any list is; where the index gives no keys between them, its file is read
// whole, since written whole it would drop the children left out. And what
// the comparison needs of a file it can name by heading it asks by heading
// (`NeedFiles`' headings): a row a trash entry names, a place a block
// placed again holds in a file the read leaves out, a text linking a
// heading gone. That file, changed or not, is cut down to those headings
// and the ones above them. A try asks for everything the index can name at
// once (step 4): the Trash's asks are followed to their end, a row asked
// for counting as held, and where they are by heading alone the comparison
// runs beside them and its asks join theirs.
import { LIBRARY_DIR, LIBRARY_BLOCK_ID, readInPart, type PartRead } from '@aleph/org'
import type { Headings } from './reload-types.js'

/** The files never read in part: the definitions and the tags' bindings are read from their whole lists. */
export const NEVER_IN_PART: ReadonlySet<string> = new Set(['tags.org', 'properties.org'])

/** The node a part of the file at `path` is read under: the one its top names, or the Library for a month of its pages. */
const partNode = (path: string, part: PartRead): string | null => part.top ?? (path.startsWith(`${LIBRARY_DIR}/`) ? LIBRARY_BLOCK_ID : null)

/**
 * Whether `part` stands for the two texts of the file at `path` in a read:
 * one whose top is left out, or read by its window, in a file that names no
 * node, is read whole.
 */
export function partStands(path: string, part: PartRead): boolean {
  return !NEVER_IN_PART.has(path) && !((part.topAjar || part.topWindowed) && partNode(path, part) === null)
}

/**
 * The files at `paths` as the index holds them (`base`) and as they load
 * (`theirs`), each changed one outside `whole` cut down to what differs
 * (`readInPart`, EA15b part 4), a list that changed at one end read by its
 * window (part 4c), for `FilesReload.texts`. A Library month's top is the
 * Library. A file whose top is left out, or read by its window, and names
 * no node is read whole. `made` holds the parts the jobs process cut already
 * (`found-job.ts`): each stands for its file's two texts, which `base` and
 * `theirs` then leave out, and is one `partStands` passed.
 *
 * A file of `keep` outside `whole` is cut with the headings `keep` names
 * kept, and the ones above them, whether or not it changed (part 4c): its
 * two texts are in `base` and `theirs`, and a part `made` holds of it is
 * left unused, since the jobs process cut it without them. An unchanged
 * Library month so cut puts no Library into `ajar`: the Library's list
 * spans files, a month the read leaves out holds pages of it as this one
 * does, and the list is written between neighbours with the refile behind
 * it.
 *
 * The headings `open` names in a file of `keep` come with their rows, each
 * by its own lines (part 4d). A Library month so cut keeps its window as it
 * was when a heading is kept in the run the window leaves out (`topSpans`):
 * the Library's list is written between two neighbours whatever lies
 * between them. Once a Library month of the read reads its top list as
 * changed, the Library leaves `ajar`, whatever the other months hold of it:
 * its list is then written between neighbours.
 */
export function textsInPart(
  base: ReadonlyMap<string, string>,
  theirs: ReadonlyMap<string, string>,
  whole: ReadonlySet<string>,
  made: ReadonlyMap<string, PartRead> = new Map(),
  keep: Headings = new Map(),
  open: Headings = new Map(),
): {
  before: Map<string, string>
  after: Map<string, string>
  parts: Set<string>
  ajar: Map<string, string>
  windowed: Map<string, string>
  headings: number
  kept: number
} {
  const before = new Map(base)
  const after = new Map(theirs)
  const parts = new Set<string>()
  const ajar = new Map<string, string>()
  const windowed = new Map<string, string>()
  let headings = 0
  let kept = 0
  /** A Library month's part reads the Library's list as changed: its pages there in full, or by their window. */
  let libraryRead = false
  const take = (path: string, part: PartRead, top = true) => {
    if (path.startsWith(`${LIBRARY_DIR}/`) && !part.topAjar && part.headings.before + part.headings.after > 0 && part.before !== part.after) libraryRead = true
    before.set(path, part.before)
    after.set(path, part.after)
    parts.add(path)
    for (const id of part.ajar) ajar.set(id, path)
    const node = partNode(path, part)
    if (node !== null && part.topAjar && top) ajar.set(node, path)
    for (const id of part.windowed) windowed.set(id, path)
    if (node !== null && part.topWindowed) windowed.set(node, path)
    headings += part.headings.after
    kept += part.kept.after
  }
  for (const [path, was] of base) {
    const is = theirs.get(path)
    if (is === undefined || whole.has(path) || NEVER_IN_PART.has(path)) continue
    const ids = keep.get(path)
    if (ids === undefined && (is === was || made.has(path))) continue
    const rows = open.get(path)
    const part = readInPart(
      was,
      is,
      ids === undefined
        ? { window: true }
        : { window: true, keep: ids, topSpans: path.startsWith(`${LIBRARY_DIR}/`), ...(rows === undefined ? {} : { open: rows }) },
    )
    // An unchanged Library month read for a few of its pages puts no Library into `ajar` (decision 7).
    if (partStands(path, part)) take(path, part, !(is === was && path.startsWith(`${LIBRARY_DIR}/`)))
  }
  for (const [path, part] of made) if (!keep.has(path)) take(path, part)
  // The Library's list read as changed in one month is written between
  // neighbours, whatever the other months hold of it: it is not ajar for a
  // month whose pages read alike (part 4d).
  if (libraryRead) ajar.delete(LIBRARY_BLOCK_ID)
  return { before, after, parts, ajar, windowed, headings, kept }
}
