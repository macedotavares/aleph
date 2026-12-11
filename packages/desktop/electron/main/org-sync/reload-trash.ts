// The trash entries a reload by file reads (split of reload.ts, docs/plans/split-reload.md, seam 3, EA4's graft): those with a place or a heading in
// the files read, what they ask for by heading, and the entries left out of the comparison that runs beside the asks (EA15b part 4c).
import { LIBRARY_BLOCK_ID, parseTrashPlace } from '@aleph/org'
import { addToSet, present } from '@aleph/shared'
import type { IndexFiles } from './file-scope.js'
import type { Headings, FilesTexts } from './reload-types.js'

const DRAWER_ID = /^:ID:\s+(\S+)\s*$/gmu

const TRASHED_FROM = /^:TRASHED_FROM\+?:\s*(.*)$/gmu

/** A heading's drawer, its `:ID:` and its `:TRASHED:` lines among the rest. */
const TRASHED_DRAWER = /^\*+ [^\n]*\n:PROPERTIES:\n((?::[^\n]*\n)*?):END:$/gmu

/**
 * Each heading of a trash file's text that went to the trash, and the
 * `:TRASHED:` stamp it went at, in the file's order: two in one minute read
 * the same stamp (#105).
 */
export function trashedStamps(text: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of text.matchAll(TRASHED_DRAWER)) {
    const drawer = present(m[1])
    const id = /^:ID:\s+(\S+)\s*$/mu.exec(drawer)?.[1]
    const at = /^:TRASHED:\s+(.*?)\s*$/mu.exec(drawer)?.[1]
    if (id !== undefined && at !== undefined && !out.has(id)) out.set(id, at)
  }
  return out
}

/** The ids of the headings in `text`. */
function idsIn(text: string): string[] {
  return [...text.matchAll(DRAWER_ID)].map((m) => present(m[1]))
}

/** A trash file's text cut into its entries, each a top-level heading with its rows, after the lines before them. */
function trashEntries(text: string): { head: string; entries: Array<{ key: string; text: string }> } {
  const at = text.search(/^\* /mu)
  if (at === -1) return { head: text, entries: [] }
  const entries = text
    .slice(at)
    .split(/^(?=\* )/mu)
    .map((entry) => ({ key: idsIn(entry)[0] ?? entry, text: entry }))
  return { head: text.slice(0, at), entries }
}

/**
 * The trash entries a reload by file reads (EA4's graft): those with a place
 * or a heading in the files read. One with places in files the read leaves
 * out needs them read; one changed with no place left anywhere goes to the
 * Library as an orphan, beyond the read, which then reads everything. The
 * others are the index's.
 *
 * What an entry names that the texts don't hold is asked by heading
 * (`headings`, EA15b part 4c): its file is cut down to the row and the ones
 * above it. A place's parent is asked for with its rows (`open`, part 4d),
 * since the graft reads the whole list the entry stood in: a parent the
 * texts leave out, one held with children left out, and one whose list is
 * read by its window. The Library, whose rows are every month's pages, and
 * a parent asked so already (`wantedRows`) and still held that way, ask for
 * that file whole (`need`). An entry that reads alike in both trash files
 * asks nothing for its place under the Library held with pages left out: it
 * stands alike in both texts, and the Library's list is not written for it.
 *
 * The asks are worked out to their end (part 4c, step 4): what a pass asks
 * for by heading counts as held in the next, where an entry that touched
 * nothing may touch a row asked for and name more, until a pass asks for
 * nothing new. No text is read for it. With asks, `before` and `after` are
 * the entries that touch what the texts do hold and ask for nothing, for a
 * comparison run beside the asks. An entry that asks is left out of it: the
 * graft would set it last under its parent, the row it goes after not being
 * there yet, and the list would read as changed where it isn't.
 */
export function trashRead(
  read: ReadonlySet<string>,
  texts: FilesTexts,
  trash: { before: string; after: string },
  where: IndexFiles,
  wantedRows: Headings = new Map(),
): { before: string; after: string; need: string[] | 'all' | null; headings: Headings; open: Headings } {
  const held = new Set([...idsIn(texts.before), ...idsIn(texts.after)])
  const before = trashEntries(trash.before)
  const after = trashEntries(trash.after)
  const was = new Map(before.entries.map((e) => [e.key, e.text]))
  const is = new Map(after.entries.map((e) => [e.key, e.text]))
  const parts = texts.parts ?? new Set<string>()
  const ajar = texts.ajar ?? new Map<string, string>()
  // The file of a list read by its window that an entry is placed in: the
  // graft sets an entry after the row its place names, or last where the
  // texts hold no such row, and a window can leave that row out, or the
  // rows the entry goes after. The Library is the exception: its pages
  // stand in the order they were made, whatever place the graft gives one.
  const windowed = (parent: string): string | null => (parent === LIBRARY_BLOCK_ID ? null : (texts.windowed?.get(parent) ?? null))
  // The file of an id the texts don't hold: one the read leaves out, or one
  // read in part, which leaves the id's heading out (EA15b part 4).
  const outside = (id: string): string | null => {
    if (held.has(id)) return null
    const file = where.headingFile(id)
    return file !== null && (!read.has(file) || parts.has(file)) ? file : null
  }
  const need = new Set<string>()
  const headings = new Map<string, Set<string>>()
  /** The headings asked for with their rows: a place's parent, whose list the graft reads in full. */
  const open = new Map<string, Set<string>>()
  const relevant = new Set<string>()
  /** The ids asked for by heading so far: held, to the next pass. */
  const asked = new Set<string>()
  /** The entries that ask for something. */
  const asking = new Set<string>()
  const entries = [...before.entries, ...after.entries].map((entry) => {
    // Each place's parent, and the row it goes after there, which the graft finds in the files.
    const from = [...entry.text.matchAll(TRASHED_FROM)].map((m) => parseTrashPlace(present(m[1]))).filter((p): p is NonNullable<typeof p> => p !== null)
    return { key: entry.key, from, ids: idsIn(entry.text), changed: was.get(entry.key) !== is.get(entry.key) }
  })
  for (;;) {
    const had = asked.size + need.size
    for (const entry of entries) {
      const { from, ids } = entry
      const places = from.flatMap((p) => (p.afterId === null ? [p.parentId] : [p.parentId, p.afterId]))
      // A place under a heading the texts hold with children left out reads
      // alike in both: it touches nothing they hold (EA15b part 4).
      const touching = (has: (id: string) => boolean) =>
        ids.some(has) || from.some((p) => !ajar.has(p.parentId) && (has(p.parentId) || (p.afterId !== null && has(p.afterId))))
      if (touching((id) => held.has(id))) relevant.add(entry.key)
      const touches = relevant.has(entry.key) || touching((id) => asked.has(id))
      if (!touches && !entry.changed) continue
      // What it names is in the texts, or is asked for by its heading; each
      // list it is placed in is there in full, or its file is read whole.
      let asks = 0
      for (const id of [...places, ...ids]) {
        const file = outside(id)
        if (file === null) continue
        addToSet(headings, file, id)
        asks++
      }
      for (const p of from) {
        // A place's parent the texts leave out is asked for with its rows:
        // the graft reads the list the entry stood in.
        const out = outside(p.parentId)
        if (out !== null) {
          addToSet(open, out, p.parentId)
          continue
        }
        // The Library held with pages left out, and an entry that reads
        // alike in both trash files: it stands alike in both texts, and the
        // Library's list is not written for it.
        if (p.parentId === LIBRARY_BLOCK_ID && !entry.changed) continue
        const file = ajar.get(p.parentId) ?? windowed(p.parentId)
        if (file === null) continue
        // A parent held with rows left out, or by its window, is asked for
        // with its rows, by its heading. The Library, whose rows are every
        // month's pages, and a parent asked so already, bring the file whole.
        if (p.parentId !== LIBRARY_BLOCK_ID && wantedRows.get(file)?.has(p.parentId) !== true) {
          addToSet(headings, file, p.parentId)
          addToSet(open, file, p.parentId)
        } else need.add(file)
        asks++
      }
      if (!touches && asks === 0) return { before: '', after: '', need: 'all', headings: new Map(), open: new Map() }
      if (asks > 0) asking.add(entry.key)
    }
    for (const ids of headings.values()) for (const id of ids) asked.add(id)
    if (asked.size + need.size === had) break
  }
  const keep = (t: { head: string; entries: Array<{ key: string; text: string }> }) =>
    t.head +
    t.entries
      .filter((e) => relevant.has(e.key) && !asking.has(e.key))
      .map((e) => e.text)
      .join('')
  return { before: keep(before), after: keep(after), need: need.size > 0 ? [...need] : null, headings, open }
}
