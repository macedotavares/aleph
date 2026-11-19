// The document your devices keep in step (EA13,
// docs/plans/ea13-devices-in-sync.md, §2): the workspace as 4,096 Loro
// documents, the buckets, a block's bucket a hash of its id that never
// changes (EA7, docs/plans/ea7-the-crdt-measured.md, The buckets). A computer
// writes it from the index (`electron/main/document/`); a phone will read
// and write it in its own language (Swift on the iPhone, M6, M7), so its
// shape, and the rules a merge decides by, are named here.
//
// A bucket holds
//
//   blocks    each of its blocks a map, its record: its own row's facts by
//             the keys below, `tags` (a map, the tag's id to 1), `fields` (a
//             map, a definition's id, or `key:<name>` for a field with none,
//             to a DocumentField), `hidden` (the tag fields × took off it,
//             by definition id), `templateDeleted` (the rows of its tags'
//             Templates taken out of it, by id), `lib` when the Library holds it, and
//             `places` (the parents it is placed under outside the Library,
//             in the order they were made) when it has two or more
//   lists     each of its blocks' child list, a movable list of entries; the
//             roots' under ''. The Library keeps no list: a record's `lib`
//             says it holds the block, and its order is its view's
//   <table>   the settings rows that belong to its blocks, a map each, keyed
//             by the row's key; the workspace's own under ''
//
// A name a block shows of another is the document's by id: a mention whose
// label follows its node is `[[id:X]]`, a value naming a node `{ ref }`, a
// tag its tag block's id. Each device writes the label from the node's name.

/** How many buckets the workspace's document is cut into (question 6). */
export const DOCUMENT_BUCKETS = 4096

/** The roots' parent, as the lists name it, and the owner of the workspace's own settings. */
export const DOCUMENT_ROOTS = ''

/**
 * An id's bucket: FNV-1a over its characters, modulo `n`. Ids are ASCII, so
 * this is FNV-1a over their UTF-8 bytes, which the Swift side computes alike.
 */
export function bucketOf(id: string, n: number = DOCUMENT_BUCKETS): number {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0) % n
}

/** The groups of buckets the Graph's places are written in, a file each (EA14d, part 5). */
export const PLACE_GROUPS = 64

/** A graph node's group of places: the group of `PLACE_GROUPS` its bucket falls in. */
export function placeGroup(id: string): number {
  return Math.floor((bucketOf(id) * PLACE_GROUPS) / DOCUMENT_BUCKETS)
}

/**
 * An entry of a child list: the block placed, a mark for a reference, and
 * for an entry a move made, the parent it came from, with when (epoch ms)
 * and the device that moved it, for the repairs after a merge (EA7, Moves).
 * `o` is where the place stood before its first move, kept through the
 * moves after it, when it isn't `from`: a row moved twice on one device and
 * once on another is two entries of one origin (EA13b).
 */
export interface DocumentEntry {
  b: string
  r?: 1
  from?: string
  o?: string
  t?: number
  p?: string
}

/** The place an entry continues: where it stood before its first move, or `parent` for one never moved. */
export function entryOrigin(e: DocumentEntry, parent: string): string {
  return e.from === undefined ? parent : (e.o ?? e.from)
}

/**
 * Whether entry `a` outranks `b` for the place they both claim: a move
 * outranks a place never moved, and of two moves the later, by time and
 * then by device. Every device ranks alike from the merged state.
 */
export function entryOutranks(a: DocumentEntry, b: DocumentEntry): boolean {
  if ((a.t === undefined) !== (b.t === undefined)) return a.t !== undefined
  if (a.t === undefined || b.t === undefined) return false
  return a.t > b.t || (a.t === b.t && (a.p ?? '') > (b.p ?? ''))
}

/** A field's value: a text, or a node by id, with the label written for it when it doesn't follow the node. */
export type DocumentValue = string | { ref: string; label?: string }

/**
 * A block's field: its values in order, and its place among the block's
 * fields. Whether it comes from a tag is read from the block's tags, as a
 * load reads it.
 */
export interface DocumentField {
  v: DocumentValue[]
  o: number
}
