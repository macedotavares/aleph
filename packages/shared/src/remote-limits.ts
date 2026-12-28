// The limits on what another person's published node may cost the reader
// (docs/plans/n5-remote-nodes.md, sections 4.3, 4.4 and 4.10, D34). An author
// can be hostile and can run an instance of their own that ignores every limit
// of the instance's code, so these are the reader's own. Every number lives
// here, so the main process, the window and the tests agree on each one.
// Characters are counted in code points, and bytes as they arrive.

/** A node's name, as a pill, a row and a toast show it and a paste writes it. */
export const NAME_MOST = 200
/** A row's text. */
export const ROW_TEXT_MOST = 5_000
/** A row's note. */
export const NOTE_MOST = 2_000
/** The tags a row draws, and the characters of each. */
export const TAGS_MOST = 20
export const TAG_MOST = 64
/** A node's properties, the characters of a property's name, its values and the characters of each. */
export const FIELDS_MOST = 50
export const FIELD_NAME_MOST = 200
export const VALUES_MOST = 20
export const VALUE_MOST = 1_000
/** An author's name. */
export const AUTHOR_NAME_MOST = 64

/** One block as received. A larger one is not kept and not shown. */
export const BLOCK_BYTES_MOST = 256 * 1024
/** One answer of an instance. */
export const ANSWER_BYTES_MOST = 2 * 1024 * 1024
/** The blocks taken from a tree's answer, and the fewer asked for when that answer is over `ANSWER_BYTES_MOST`. */
export const TREE_READ_MOST = 1_000
export const TREE_READ_SMALL = 200
/** The blocks and bytes kept for one node a reference names, with everything read under it. */
export const NODE_BLOCKS_MOST = 5_000
export const NODE_BYTES_MOST = 8 * 1024 * 1024
/** The bytes kept for one author, and for everyone. */
export const AUTHOR_BYTES_MOST = 64 * 1024 * 1024
export const ALL_BYTES_MOST = 256 * 1024 * 1024
/** An author's claim, card or release. */
export const DOCUMENT_BYTES_MOST = 16 * 1024
/** How long a node nobody looked at is kept, in days. */
export const KEEP_DAYS = 90

/** The levels drawn under a reference. */
export const DEPTH_MOST = 50
/** The rows a list draws at first, and the rows each press of "Show 200 more" adds. */
export const ROWS_FIRST = 50
export const ROWS_MORE = 200
/** The rows under a node that one ask of the window answers. */
export const UNDER_PAGE = 200
/** The signing computers of one author that are looked up. */
export const SIGNERS_MOST = 16

/** A copy younger than this is shown without asking the instance, in milliseconds. */
export const FRESH_MS = 5 * 60_000
/** The least time between two presses of "Check for changes" that read, in milliseconds. */
export const CHECK_AGAIN_MS = 10_000
/** How long an instance that didn't answer is left alone, in milliseconds. */
export const QUIET_AFTER_FAILURE_MS = 60_000
/** The reads in flight at once, for one instance and in all. */
export const AT_ONCE_INSTANCE = 4
export const AT_ONCE_ALL = 8
