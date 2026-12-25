// The one interface between the phone's host and the engine's ports (M6,
// docs/plans/m6-phone-peer.md, steps 3 and 4): the globals the host installs
// before it runs the bundle, `__sqlite`, `__fs` and `__host`, each call with
// the values it takes and gives and the errors it throws. Three places hold
// it: the Swift host (`packages/mobile/Engine/Sources/AlephEngine/`
// `SQLitePort.swift`, `FilePort.swift`, `HostPort.swift`), the ports here
// that call it, and the Node reference host the tests run on
// (`test-support/phone-host.ts`). The ports and the reference host are
// typed by this file, so a call one makes and the other lacks is a type
// error; the Swift files point here, and a change to one is made to all three.
//
// A crossing into the host costs about 0.1 µs (`PortTests.swift`), so the
// calls are as fine as better-sqlite3's own: a row is a call, never a batch.

/** A value SQLite hands back: an integer as a number up to 2^53 − 1 and as its decimal text past it, a real, text, a blob's bytes, or null. */
export type SqlValue = number | string | Uint8Array | null

/**
 * A value the host binds, as better-sqlite3 binds it: a number as a double,
 * text, a BigInt as a 64-bit integer (a RangeError past it), the bytes of a
 * typed array or an ArrayBuffer as a blob, null or undefined as NULL. Any
 * other value throws the TypeError "SQLite3 can only bind numbers, strings,
 * bigints, buffers, and null".
 */
export type SqlInput = number | string | bigint | ArrayBufferView | ArrayBuffer | null | undefined

/**
 * The values for a statement's parameters: an array by position, whose length
 * must be the parameters' count (RangeError "Too few parameter values were
 * provided" or "Too many…"); a plain object by name, each parameter's name
 * without its first character (RangeError `Missing named parameter "x"`);
 * nothing for a statement with no parameters.
 */
export type SqlValues = readonly SqlInput[] | Readonly<Record<string, SqlInput>> | null | undefined

/** A row read as an object, keyed by its columns' names; a later column of the same name wins. */
export type SqlRow = Record<string, SqlValue>

/** How a row reads: an object by column name (better-sqlite3's default), the first column alone (`pluck`), or an array (`raw`). */
export const RowShape = { object: 0, first: 1, array: 2 } as const
export type RowShape = (typeof RowShape)[keyof typeof RowShape]

/** A row in one of the three shapes. */
export type SqlShaped = SqlRow | SqlValue | SqlValue[]

/** What a statement's run changed. */
export interface SqlRun {
  changes: number
  lastInsertRowid: number | string
}

/**
 * `__sqlite`: the system's SQLite, with handles as numbers. A failure
 * SQLite reports throws an Error whose `name` is 'SqliteError' and whose
 * `code` is SQLite's extended code's name ('SQLITE_CONSTRAINT_PRIMARYKEY').
 * What an SQL function made in JavaScript throws is thrown again, the
 * identical value, from the call that ran the statement. A database opens
 * with extended codes, a busy wait of 5,000 ms, foreign keys on and
 * recursive triggers off: better-sqlite3's defaults.
 */
export interface SqlitePort {
  /** The library's version, as "3.51.0". */
  version(): string
  /** A database's handle; ":memory:" opens one in memory. Without `mustExist` a missing file is made, unless `readonly`. */
  open(path: string, readonly?: boolean, mustExist?: boolean): number
  /** Finalizes the database's statements and closes it; nothing for an unknown handle. TypeError while one of its statements runs. */
  close(db: number): void
  /** Runs every statement in `sql`. */
  exec(db: number, sql: string): void
  /** A statement's handle. `sql` holds exactly one statement (trailing `;`, blanks and comments allowed), else RangeError "The supplied SQL string contains more than one statement" or "…contains no statements". */
  prepare(db: number, sql: string): number
  /** Lets the statement go; nothing for an unknown handle. */
  finalize(stmt: number): void
  /** The names of the columns it returns; [] for a statement that returns no data. */
  columns(stmt: number): string[]
  /** Each parameter's name as written ("@id", ":id", "$id", "?1"), "" for a bare "?". */
  parameters(stmt: number): string[]
  /** Whether it changes nothing (sqlite3_stmt_readonly). */
  readonly(stmt: number): boolean
  /** Resets the statement, clears its values and binds `values`. */
  bind(stmt: number, values: SqlValues): void
  /** One step: true when a row is ready, false when the statement is done. It does not reset at the end, and nothing locks the statement between steps. */
  step(stmt: number): boolean
  /** The current row in `shape`. Shapes first and array throw the TypeError "This statement does not return data" for a statement with no columns. */
  row(stmt: number, shape: RowShape): SqlShaped
  /** Back to its start. */
  reset(stmt: number): void
  /** Binds, steps to the end and resets. */
  run(stmt: number, values: SqlValues): SqlRun
  /** Binds, reads the first row in `shape` and resets; undefined when there is none. */
  get(stmt: number, values: SqlValues, shape: RowShape): SqlShaped | undefined
  /** Binds, reads every row in `shape` and resets. */
  all(stmt: number, values: SqlValues, shape: RowShape): SqlShaped[]
  /** The rows the last statement changed. */
  changes(db: number): number
  /** The rowid of the last row inserted. */
  lastInsertRowid(db: number): number | string
  /** Whether a transaction is open. */
  inTransaction(db: number): boolean
  /**
   * Makes `fn` the SQL function `name`, called back while a statement runs, with its arguments read as
   * rows are. `argc` is how many arguments it takes; -1, null or undefined for any number. A return
   * value converts as a bound value does, and a boolean or another object throws the TypeError
   * "User-defined function name() returned an invalid value".
   */
  function(db: number, name: string, fn: (...args: SqlValue[]) => SqlInput, argc?: number | null, deterministic?: boolean): void
}

/** What a folder entry or a path is. */
export type FileKind = 'file' | 'folder' | 'link' | 'other'

/** A folder's entry. */
export interface FileEntry {
  name: string
  kind: FileKind
}

/** What `stat` reads, following links. */
export interface FileStat {
  kind: FileKind
  size: number
  mtimeMs: number
  blocks: number
}

/** The port's two roots: the workspace folder and the phone's own data folder, each an absolute path, standardized. */
export interface FileRoots {
  folder: string
  data: string
}

/** What the port writes: text as UTF-8, or the bytes of a typed array or an ArrayBuffer. Anything else is the TypeError "The data to write is text or bytes". */
export type FileData = string | ArrayBufferView | ArrayBuffer

/**
 * `__fs`: synchronous file calls on the two roots. A path must be absolute
 * (EINVAL), is standardized, and must lie in a root (EACCES; a `..` that
 * leaves one counts). A failure throws an Error with Node's fields: `code`
 * ('ENOENT'), `errno` (negative, -2 for ENOENT), `syscall`, `path`, and
 * `dest` for a rename; its message reads "ENOENT: no such file or directory,
 * open '/x'", the reason as the system's error text in lower case. In the
 * workspace folder each call goes through NSFileCoordinator, and a file
 * iCloud has not brought lists as its placeholder `.<name>.icloud` (a file of
 * size 0 to `stat`, while its own name reads as missing).
 */
export interface FilePort {
  /** The two roots. */
  roots(): FileRoots
  /** The file's bytes, or `length` of them from `offset` (both or neither), clamped to the file. EISDIR for a folder. */
  read(path: string, offset?: number, length?: number): Uint8Array
  /** The file's text, read as UTF-8; bytes that are no UTF-8 read as U+FFFD. */
  readText(path: string): string
  /** Replaces what the file holds with `data`, making it when missing. */
  write(path: string, data: FileData): void
  /** Adds `data` at the file's end, making it when missing. */
  append(path: string, data: FileData): void
  /** Cuts or extends the file to `size` bytes; its errors name the syscall 'open'. */
  truncate(path: string, size: number): void
  /** A folder's entries, in no order. */
  list(path: string): FileEntry[]
  /** What is at `path`, following links; null when nothing is (only ENOENT gives null). */
  stat(path: string): FileStat | null
  /** Moves `from` to `to`, replacing a file there; both in one root, else EXDEV. */
  rename(from: string, to: string): void
  /** True when something was removed, false when nothing was there. A folder needs `recursive`, else EISDIR. */
  remove(path: string, recursive?: boolean): boolean
  /** Makes the folder; with `recursive` its missing parents too, and a folder already there is fine. Without it, EEXIST. */
  makeFolder(path: string, recursive?: boolean): void
}

/** A log line's level. */
export type LogLevel = 'debug' | 'info' | 'log' | 'warn' | 'error'

/** The digests the host computes. */
export type DigestAlgorithm = 'sha1' | 'sha256'

/** `__host`: the clocks, random bytes, digests and the log. */
export interface HostPort {
  /** Whole ms since 1970, as Date.now() gives it. */
  now(): number
  /** Ms from a clock that only moves forward, with a fraction: what performance.now() reads. */
  monotonic(): number
  /** `count` random bytes, 0 to 65,536 (RangeError past it), from the system's generator. */
  random(count: number): Uint8Array
  /** One line of the phone's log; `level` 'log' when it is missing. */
  log(text: string, level?: LogLevel): void
  /**
   * The digest of `data`'s bytes (a typed array or an ArrayBuffer): 20 bytes for SHA-1, 32 for
   * SHA-256. Another algorithm is the RangeError "digest's algorithm must be sha1 or sha256", and
   * data that is not bytes the TypeError "digest's data must be bytes".
   */
  digest(algorithm: DigestAlgorithm, data: ArrayBufferView | ArrayBuffer): Uint8Array
}

/** The globals the host installs, by name. Loro's (`__loro`) joins them in M6a's step 5. */
export interface HostGlobals {
  __sqlite: SqlitePort
  __fs: FilePort
  __host: HostPort
}
