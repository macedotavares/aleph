// The phone's host as Node can give it (M6, docs/plans/m6-phone-peer.md,
// steps 3 and 4): the reference host the ports' tests and the bundle's test
// run on. It gives `__sqlite` on better-sqlite3, `__fs` on node:fs held to
// its two roots, and `__host` on Node's clocks, random bytes and node:crypto,
// each typed by `phone-engine/ports/host-interface.ts`, the interface the
// Swift host gives (`packages/mobile/Engine/Sources/AlephEngine/`). Each call
// answers what the Swift host answers, with the same values, the same errors
// and the same messages; what it can't give the same is named where it is.
//
// The values it makes are the engine's realm's: a test that runs the bundle
// in a context of its own passes that context's globals, so a Uint8Array or
// an Error it gets passes `instanceof` there, as JavaScriptCore's one realm
// gives it on the phone.

import Database from 'better-sqlite3'
import { createHash, randomBytes } from 'node:crypto'
import * as fs from 'node:fs'
import { constants } from 'node:os'
import { isAbsolute, normalize, resolve, sep } from 'node:path'
import { types } from 'node:util'
import {
  RowShape,
  type FileEntry,
  type FileKind,
  type FilePort,
  type FileRoots,
  type FileStat,
  type HostGlobals,
  type HostPort,
  type LogLevel,
  type SqlRun,
  type SqlShaped,
  type SqlValue,
  type SqlitePort,
} from '../electron/main/phone-engine/ports/host-interface.js'

/** The constructors a host makes values with: the engine's realm's. */
export interface Realm {
  Uint8Array: Uint8ArrayConstructor
  Error: ErrorConstructor
  TypeError: TypeErrorConstructor
  RangeError: RangeErrorConstructor
}

/** Values in the engine's realm, and the checks of the arguments every Swift port makes (`Bridge.swift`). */
class Values {
  constructor(private readonly realm: Realm) {}

  bytes(from: Uint8Array): Uint8Array {
    const out = new this.realm.Uint8Array(from.length)
    out.set(from)
    return out
  }

  error(kind: 'Error' | 'TypeError' | 'RangeError', message: string, fields: Record<string, unknown> = {}): Error {
    return Object.assign(new this.realm[kind](message), fields)
  }

  /** An argument that must be a whole number. */
  integer(value: unknown, what: string): number {
    if (typeof value !== 'number') throw this.error('TypeError', `${what} must be a number`)
    if (!Number.isSafeInteger(value) && !(Number.isInteger(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER))
      throw this.error('RangeError', `${what} must be a whole number`)
    return value
  }

  /** An argument that must be text. */
  string(value: unknown, what: string): string {
    if (typeof value !== 'string') throw this.error('TypeError', `${what} must be text`)
    return value
  }
}

/** An argument read as JavaScript's `if` reads it. */
const flag = (value: unknown): boolean => Boolean(value)

/** The bytes of a typed array or an ArrayBuffer, of any realm; null for any other value. */
function bytesIn(value: unknown): Uint8Array | null {
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
  if (types.isArrayBuffer(value)) return new Uint8Array(value)
  return null
}

const LARGEST = 2n ** 63n - 1n

// --- __sqlite ------------------------------------------------------------------

/**
 * A statement's parameters as SQLite numbers them, each by its name with its
 * mark, `''` for a bare `?`: read past strings, quoted names and comments.
 * better-sqlite3 gives no names, so they are read from the text.
 */
function parametersOf(sql: string): string[] {
  // A numbered `?3` can leave slots before it with no name yet.
  const names: Array<string | undefined> = []
  const quotes: Record<string, string> = { "'": "'", '"': '"', '`': '`', '[': ']' }
  // The last character of what starts at `from` and ends with `needle`, or the text's end.
  const through = (needle: string, from: number): number => {
    const at = sql.indexOf(needle, from)
    return at === -1 ? sql.length : at + needle.length - 1
  }
  for (let i = 0; i < sql.length; i++) {
    const c = sql.charAt(i)
    const close = quotes[c]
    if (close !== undefined) i = through(close, i + 1)
    else if (sql.startsWith('--', i)) i = through('\n', i)
    else if (sql.startsWith('/*', i)) i = through('*/', i + 2)
    else if (c === '?') {
      const digits = /^\d+/.exec(sql.slice(i + 1))?.[0]
      if (digits === undefined) names.push('')
      else {
        names[Number(digits) - 1] = `?${digits}`
        i += digits.length
      }
    } else if (':@$'.includes(c) && /[A-Za-z_]/.test(sql.charAt(i + 1))) {
      const name = c + (/^[A-Za-z0-9_]+/.exec(sql.slice(i + 1))?.[0] ?? '')
      if (!names.includes(name)) names.push(name)
      i += name.length - 1
    }
  }
  return Array.from(names, (n) => n ?? '')
}

interface HeldDatabase {
  db: Database.Database
  statements: Set<number>
}

interface HeldStatement {
  db: HeldDatabase
  stmt: Database.Statement
  columns: string[]
  parameters: string[]
  /** better-sqlite3's arguments for the values bound last; null until a call binds. */
  args: unknown[] | null
  /** The steps under way: better-sqlite3's iterator, and the row it is at. */
  rows: Iterator<unknown[]> | null
  row: unknown[] | null
  /** Its last step found the end: Apple's SQLite is built with SQLITE_OMIT_AUTORESET, so the next step fails, and resets it. */
  ended: boolean
}

/**
 * `__sqlite` on better-sqlite3, in its unsafe mode, so a write runs while
 * another statement's steps are under way, as SQLite allows and the Swift
 * port does. Two things stay better-sqlite3's: its SQLite's version, and an
 * SQL function that runs a statement on its own connection, which it
 * refuses as busy.
 */
class ReferenceSqlite implements SqlitePort {
  private readonly dbs = new Map<number, HeldDatabase>()
  private readonly stmts = new Map<number, HeldStatement>()
  private next = 1
  /** What an SQL function threw while the statement that called it ran: thrown again, the identical value. */
  private thrown: { value: unknown } | null = null

  constructor(private readonly v: Values) {}

  version(): string {
    const db = new Database(':memory:')
    try {
      return db.prepare('SELECT sqlite_version()').pluck().get() as string
    } finally {
      db.close()
    }
  }

  open(path: unknown, readonly?: unknown, mustExist?: unknown): number {
    const file = this.v.string(path, "The database's path")
    const db = this.sqlite(() => new Database(file, { readonly: flag(readonly), fileMustExist: flag(mustExist) }))
    db.unsafeMode(true)
    db.pragma('foreign_keys = ON')
    db.pragma('recursive_triggers = OFF')
    const id = this.next++
    this.dbs.set(id, { db, statements: new Set() })
    return id
  }

  close(db: unknown): void {
    const id = this.v.integer(db, 'The database')
    const held = this.dbs.get(id)
    if (held === undefined) return
    for (const s of held.statements) this.stop(this.stmts.get(s))
    this.sqlite(() => held.db.close())
    for (const s of held.statements) this.stmts.delete(s)
    this.dbs.delete(id)
  }

  exec(db: unknown, sql: unknown): void {
    const held = this.database(db)
    const text = this.v.string(sql, 'The SQL')
    this.sqlite(() => held.db.exec(text))
  }

  prepare(db: unknown, sql: unknown): number {
    const held = this.database(db)
    const text = this.v.string(sql, 'The SQL')
    const stmt = this.sqlite(() => held.db.prepare(text))
    stmt.safeIntegers(true)
    if (stmt.reader) stmt.raw(true)
    const id = this.next++
    this.stmts.set(id, {
      db: held,
      stmt,
      columns: stmt.reader ? stmt.columns().map((c) => c.name) : [],
      parameters: parametersOf(text),
      args: null,
      rows: null,
      row: null,
      ended: false,
    })
    held.statements.add(id)
    return id
  }

  finalize(stmt: unknown): void {
    const id = this.v.integer(stmt, 'The statement')
    const held = this.stmts.get(id)
    if (held === undefined) return
    this.stop(held)
    held.db.statements.delete(id)
    this.stmts.delete(id)
  }

  columns(stmt: unknown): string[] {
    return [...this.statement(stmt).columns]
  }

  parameters(stmt: unknown): string[] {
    return [...this.statement(stmt).parameters]
  }

  readonly(stmt: unknown): boolean {
    return this.statement(stmt).stmt.readonly
  }

  bind(stmt: unknown, values: unknown): void {
    const s = this.statement(stmt)
    this.stop(s)
    s.args = this.argsFor(s, values)
  }

  step(stmt: unknown): boolean {
    const s = this.statement(stmt)
    if (s.ended) {
      this.stop(s)
      throw this.v.error('Error', 'no more rows available', { name: 'SqliteError', code: 'SQLITE_DONE' })
    }
    const rows = (s.rows ??= this.sqlite(() => this.started(s)))
    const next = this.sqlite(() => rows.next())
    if (next.done === true) {
      this.stop(s)
      s.ended = true
      return false
    }
    s.row = next.value
    return true
  }

  row(stmt: unknown, shape: unknown): SqlShaped {
    const s = this.statement(stmt)
    return this.shaped(s, s.row ?? s.columns.map(() => null), this.shape(shape, s))
  }

  reset(stmt: unknown): void {
    this.stop(this.statement(stmt))
  }

  run(stmt: unknown, values: unknown): SqlRun {
    const s = this.statement(stmt)
    this.stop(s)
    const args = (s.args = this.argsFor(s, values))
    const done = this.sqlite(() => s.stmt.run(...args))
    return { changes: done.changes, lastInsertRowid: this.number(done.lastInsertRowid) }
  }

  get(stmt: unknown, values: unknown, shape: unknown): SqlShaped | undefined {
    const s = this.statement(stmt)
    const k = this.shape(shape, s)
    this.stop(s)
    const args = (s.args = this.argsFor(s, values))
    // A statement that returns no data runs, as one step of it runs it.
    if (s.columns.length === 0) {
      this.sqlite(() => s.stmt.run(...args))
      return undefined
    }
    const row = this.sqlite(() => s.stmt.get(...args)) as unknown[] | undefined
    return row === undefined ? undefined : this.shaped(s, row, k)
  }

  all(stmt: unknown, values: unknown, shape: unknown): SqlShaped[] {
    const s = this.statement(stmt)
    const k = this.shape(shape, s)
    this.stop(s)
    const args = (s.args = this.argsFor(s, values))
    if (s.columns.length === 0) {
      this.sqlite(() => s.stmt.run(...args))
      return []
    }
    return (this.sqlite(() => s.stmt.all(...args)) as unknown[][]).map((row) => this.shaped(s, row, k))
  }

  changes(db: unknown): number {
    const held = this.database(db)
    return Number(this.sqlite(() => held.db.prepare('SELECT changes()').pluck().get()))
  }

  lastInsertRowid(db: unknown): number | string {
    const held = this.database(db)
    return this.number(this.sqlite(() => held.db.prepare('SELECT last_insert_rowid()').pluck().safeIntegers(true).get()))
  }

  inTransaction(db: unknown): boolean {
    return this.database(db).db.inTransaction
  }

  function(db: unknown, name: unknown, fn: unknown, argc?: unknown, deterministic?: unknown): void {
    const held = this.database(db)
    const text = this.v.string(name, "The function's name")
    if (typeof fn !== 'function') throw this.v.error('TypeError', 'Expected a function')
    const count = argc === null || argc === undefined ? -1 : this.v.integer(argc, "The function's argument count")
    const call = (...args: unknown[]): unknown => {
      try {
        return this.answer((fn as (...a: SqlValue[]) => unknown)(...args.map((a) => this.value(a))), text)
      } catch (err) {
        this.thrown = { value: err }
        throw err
      }
    }
    if (count >= 0) Object.defineProperty(call, 'length', { value: count })
    this.sqlite(() => held.db.function(text, { deterministic: flag(deterministic), varargs: count < 0, safeIntegers: true }, call))
  }

  // --- handles, values and errors ---

  private database(value: unknown): HeldDatabase {
    const held = this.dbs.get(this.v.integer(value, 'The database'))
    if (held === undefined) throw this.v.error('TypeError', 'The database is not open')
    return held
  }

  private statement(value: unknown): HeldStatement {
    const held = this.stmts.get(this.v.integer(value, 'The statement'))
    if (held === undefined) throw this.v.error('TypeError', 'The statement has been finalized')
    return held
  }

  private stop(s: HeldStatement | undefined): void {
    if (s === undefined) return
    s.rows?.return?.()
    s.rows = null
    s.row = null
    s.ended = false
  }

  /** The iteration a first step starts, with the values bound last (NULL for each, when none were). */
  private started(s: HeldStatement): Iterator<unknown[]> {
    const args = (s.args ??= this.argsFor(
      s,
      s.parameters.map(() => null),
    ))
    if (s.columns.length > 0) return s.stmt.iterate(...args) as Iterator<unknown[]>
    s.stmt.run(...args)
    return [][Symbol.iterator]()
  }

  private shape(value: unknown, s: HeldStatement): RowShape {
    const raw = value === null || value === undefined ? 0 : this.v.integer(value, "The row's shape")
    if (raw !== RowShape.object && raw !== RowShape.first && raw !== RowShape.array) throw this.v.error('RangeError', "The row's shape is 0, 1 or 2")
    if (raw !== RowShape.object && s.columns.length === 0) throw this.v.error('TypeError', 'This statement does not return data')
    return raw
  }

  private shaped(s: HeldStatement, raw: readonly unknown[], shape: RowShape): SqlShaped {
    if (shape === RowShape.first) return this.value(raw[0])
    if (shape === RowShape.array) return raw.map((v) => this.value(v))
    const out: Record<string, SqlValue> = {}
    s.columns.forEach((name, i) => {
      out[name] = this.value(raw[i])
    })
    return out
  }

  /** A value as the Swift port reads it: an integer as a number up to 2^53 − 1, past it as its decimal text; a blob as a Uint8Array. */
  private value(raw: unknown): SqlValue {
    if (typeof raw === 'bigint') return this.number(raw)
    if (raw instanceof Uint8Array) return this.v.bytes(raw)
    return raw as SqlValue
  }

  private number(raw: unknown): number | string {
    const n = typeof raw === 'bigint' ? raw : BigInt(raw as number)
    return n >= -BigInt(Number.MAX_SAFE_INTEGER) && n <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(n) : n.toString()
  }

  /** A value to bind, as the Swift port takes it, in the form better-sqlite3 binds. */
  private bindable(value: unknown): unknown {
    if (value === null || value === undefined) return null
    if (typeof value === 'number' || typeof value === 'string') return value
    const bytes = bytesIn(value)
    if (bytes !== null) return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    if (typeof value === 'bigint') {
      if (value > LARGEST || value < -LARGEST - 1n) throw this.v.error('RangeError', 'The bound string, buffer, or bigint is too big')
      return value
    }
    throw this.v.error('TypeError', 'SQLite3 can only bind numbers, strings, bigints, buffers, and null')
  }

  /** What an SQL function made in JavaScript returns, as SQLite takes it. */
  private answer(out: unknown, name: string): unknown {
    if (out === null || out === undefined) return null
    if (typeof out === 'number' || typeof out === 'string' || typeof out === 'bigint') return this.bindable(out)
    if (bytesIn(out) !== null) return this.bindable(out)
    throw this.v.error('TypeError', `User-defined function ${name}() returned an invalid value`)
  }

  /** The values the Swift port binds, one for each parameter: an array by position, an object by name. */
  private valuesFor(s: HeldStatement, values: unknown): unknown[] {
    const expected = s.parameters.length
    const few = () => this.v.error('RangeError', 'Too few parameter values were provided')
    if (values === null || values === undefined) {
      if (expected > 0) throw few()
      return []
    }
    if (typeof values !== 'object') throw this.v.error('TypeError', 'The values are an array or an object')
    if (Array.isArray(values)) {
      if (values.length > expected) throw this.v.error('RangeError', 'Too many parameter values were provided')
      if (values.length < expected) throw few()
      return values.map((v) => this.bindable(v))
    }
    const named = values as Record<string, unknown>
    return s.parameters.map((name) => {
      if (name === '') throw few()
      const key = name.slice(1)
      if (!(key in named)) throw this.v.error('RangeError', `Missing named parameter "${key}"`)
      return this.bindable(named[key])
    })
  }

  /** better-sqlite3's arguments for those values: a bare `?` by position, any other by its name without its mark. */
  private argsFor(s: HeldStatement, values: unknown): unknown[] {
    const each = this.valuesFor(s, values)
    const positional: unknown[] = []
    const named: Record<string, unknown> = {}
    s.parameters.forEach((name, i) => {
      if (name === '') positional.push(each[i])
      else named[name.slice(1)] = each[i]
    })
    return Object.keys(named).length > 0 ? [...positional, named] : positional
  }

  /** Runs a call of better-sqlite3's, its errors thrown as the Swift port throws them. */
  private sqlite<T>(run: () => T): T {
    this.thrown = null
    try {
      return run()
    } catch (err) {
      const thrown = this.takeThrown()
      if (thrown !== null && thrown.value === err) throw err
      throw this.translated(err)
    }
  }

  private takeThrown(): { value: unknown } | null {
    const thrown = this.thrown
    this.thrown = null
    return thrown
  }

  private translated(err: unknown): unknown {
    if (err instanceof Database.SqliteError) return this.v.error('Error', err.message, { name: 'SqliteError', code: err.code })
    // better-sqlite3 looks for a database's folder itself; SQLite, as the Swift port calls it, can't open the file.
    if (err instanceof TypeError && err.message.includes('directory does not exist'))
      return this.v.error('Error', 'unable to open database file', { name: 'SqliteError', code: 'SQLITE_CANTOPEN' })
    if (err instanceof TypeError) return this.v.error('TypeError', err.message)
    if (err instanceof RangeError) return this.v.error('RangeError', err.message)
    return err
  }
}

// --- __fs ------------------------------------------------------------------------

/** The system's text for each code the Swift port names, in lower case, as `strerror` gives it on Apple's systems. */
const REASONS: Record<string, string> = {
  EPERM: 'operation not permitted',
  ENOENT: 'no such file or directory',
  EIO: 'input/output error',
  EBADF: 'bad file descriptor',
  EAGAIN: 'resource temporarily unavailable',
  ENOMEM: 'cannot allocate memory',
  EACCES: 'permission denied',
  EBUSY: 'resource busy',
  EEXIST: 'file exists',
  EXDEV: 'cross-device link',
  ENOTDIR: 'not a directory',
  EISDIR: 'is a directory',
  EINVAL: 'invalid argument',
  ENFILE: 'too many open files in system',
  EMFILE: 'too many open files',
  EFBIG: 'file too large',
  ENOSPC: 'no space left on device',
  EROFS: 'read-only file system',
  ELOOP: 'too many levels of symbolic links',
  ENAMETOOLONG: 'file name too long',
  ENOTEMPTY: 'directory not empty',
  EDQUOT: 'disc quota exceeded',
  ETIMEDOUT: 'operation timed out',
  ECANCELED: 'operation canceled',
  EINTR: 'interrupted system call',
}

type Root = 'folder' | 'data'

/** A path's standard form, as Foundation's `standardizedFileURL` gives it: no `.` or `..`, no slash at its end, and no leading `/private` when the path without it exists. */
function standardized(path: string): string {
  const out = normalize(path)
  const trimmed = out.length > 1 && out.endsWith(sep) ? out.slice(0, -1) : out
  const shorter = trimmed.startsWith('/private/') ? trimmed.slice('/private'.length) : null
  return shorter !== null && fs.existsSync(shorter) ? shorter : trimmed
}

const PRIVATE_TOPS = ['/var/', '/tmp/', '/etc/']

/** The other name of a path under the folders Apple's systems keep in /private (`/var/…` for `/private/var/…` and back), as the Swift port's `privateTwin`. */
function privateTwin(path: string): string | null {
  if (path.startsWith('/private/')) {
    const rest = path.slice('/private'.length)
    return PRIVATE_TOPS.some((top) => rest.startsWith(top)) ? rest : null
  }
  return PRIVATE_TOPS.some((top) => path.startsWith(top)) ? `/private${path}` : null
}

/** A root's names: as given, with its links resolved, and each one's /private twin, so a path by any of them reaches it. */
function forms(root: string): string[] {
  const all = new Set([standardized(resolve(root))])
  try {
    all.add(fs.realpathSync(resolve(root)))
  } catch {
    // why: a root not made yet has no links to resolve.
  }
  for (const form of [...all]) {
    const twin = privateTwin(form)
    if (twin !== null) all.add(twin)
  }
  return [...all]
}

function kindOf(st: fs.Stats | fs.BigIntStats | fs.Dirent): FileKind {
  if (st.isFile()) return 'file'
  if (st.isDirectory()) return 'folder'
  if (st.isSymbolicLink()) return 'link'
  return 'other'
}

/** `__fs` on node:fs. A file iCloud keeps away from the folder never happens here: a placeholder on disk lists as the file it is. */
class ReferenceFiles implements FilePort {
  private readonly given: FileRoots
  private readonly folders: string[]
  private readonly datas: string[]

  constructor(
    roots: FileRoots,
    private readonly v: Values,
  ) {
    this.given = { folder: standardized(resolve(roots.folder)), data: standardized(resolve(roots.data)) }
    this.folders = forms(roots.folder)
    this.datas = forms(roots.data)
  }

  roots(): FileRoots {
    return { ...this.given }
  }

  read(path: unknown, offset?: unknown, length?: unknown): Uint8Array {
    const at = this.place(path, 'open')
    const range = offset === null || offset === undefined ? null : ([this.v.integer(offset, 'The offset'), this.v.integer(length, 'The length')] as const)
    return this.v.bytes(this.bytes(at, range))
  }

  readText(path: unknown): string {
    return Buffer.from(this.bytes(this.place(path, 'open'), null)).toString('utf8')
  }

  write(path: unknown, data: unknown): void {
    this.put(path, data, 'w')
  }

  append(path: unknown, data: unknown): void {
    this.put(path, data, 'a')
  }

  truncate(path: unknown, size: unknown): void {
    const at = this.place(path, 'open')
    const to = this.v.integer(size, 'The size')
    this.node('open', at, () => {
      fs.truncateSync(at, to)
    })
  }

  list(path: unknown): FileEntry[] {
    const at = this.place(path, 'scandir')
    return this.node('scandir', at, () => fs.readdirSync(at, { withFileTypes: true })).map((d) => ({ name: d.name, kind: kindOf(d) }))
  }

  stat(path: unknown): FileStat | null {
    const at = this.place(path, 'stat')
    let st: fs.BigIntStats
    try {
      st = fs.statSync(at, { bigint: true })
    } catch (err) {
      if ((err as { code?: unknown }).code === 'ENOENT') return null
      throw this.posix((err as { code?: string }).code ?? 'EIO', 'stat', at)
    }
    // The Swift port's sum: seconds in ms, plus the nanoseconds in ms.
    const mtimeMs = Number(st.mtimeNs / 1_000_000_000n) * 1000 + Number(st.mtimeNs % 1_000_000_000n) / 1_000_000
    return { kind: kindOf(st), size: Number(st.size), mtimeMs, blocks: Number(st.blocks) }
  }

  rename(from: unknown, to: unknown): void {
    const source = this.place(from, 'rename')
    const target = this.place(to, 'rename')
    if (this.rootOf(source) !== this.rootOf(target)) throw this.posix('EXDEV', 'rename', source, target)
    this.node(
      'rename',
      source,
      () => {
        fs.renameSync(source, target)
      },
      target,
    )
  }

  remove(path: unknown, recursive?: unknown): boolean {
    const at = this.place(path, 'rm')
    let st: fs.Stats
    try {
      st = fs.lstatSync(at)
    } catch (err) {
      if ((err as { code?: unknown }).code === 'ENOENT') return false
      throw this.posix((err as { code?: string }).code ?? 'EIO', 'lstat', at)
    }
    if (!st.isDirectory()) {
      this.node('unlink', at, () => {
        fs.unlinkSync(at)
      })
      return true
    }
    if (!flag(recursive)) throw this.posix('EISDIR', 'rm', at)
    this.node('rm', at, () => {
      fs.rmSync(at, { recursive: true, force: true })
    })
    return true
  }

  makeFolder(path: unknown, recursive?: unknown): void {
    const at = this.place(path, 'mkdir')
    if (!flag(recursive)) {
      this.node('mkdir', at, () => {
        fs.mkdirSync(at, 0o755)
      })
      return
    }
    // The folders missing, from the deepest up, then made from the top down, as the Swift port makes them.
    const missing: string[] = []
    for (let up = at; ; ) {
      const st = this.found(up)
      if (st !== undefined) {
        if (!st.isDirectory()) throw this.posix('EEXIST', 'mkdir', up)
        break
      }
      missing.push(up)
      const parent = standardized(resolve(up, '..'))
      if (parent === up) break
      up = parent
    }
    for (const folder of missing.reverse())
      try {
        fs.mkdirSync(folder, 0o755)
      } catch (err) {
        if ((err as { code?: unknown }).code !== 'EEXIST') throw this.posix((err as { code?: string }).code ?? 'EIO', 'mkdir', folder)
      }
  }

  // --- roots, bytes and errors ---

  /** What is at `path`, or undefined when nothing is. Only ENOENT reads as nothing: a file in the path's way fails with ENOTDIR, which statSync's own `throwIfNoEntry` would hide. */
  private found(path: string): fs.Stats | undefined {
    try {
      return fs.statSync(path)
    } catch (err) {
      const code = (err as { code?: unknown }).code
      if (code === 'ENOENT') return undefined
      throw this.posix(typeof code === 'string' ? code : 'EIO', 'mkdir', path)
    }
  }

  /** The path asked for, standardized, once it lies in a root. */
  private place(asked: unknown, syscall: string): string {
    const path = this.v.string(asked, 'The path')
    if (!isAbsolute(path)) throw this.posix('EINVAL', syscall, path, undefined, 'the path is not absolute')
    const at = standardized(path)
    if (this.rootOf(at) === null) throw this.posix('EACCES', syscall, path, undefined, 'outside the workspace folder and the data folder')
    return at
  }

  private rootOf(path: string): Root | null {
    const inside = (roots: string[]) => roots.some((r) => path === r || path.startsWith(r === sep ? r : r + sep))
    if (inside(this.folders)) return 'folder'
    return inside(this.datas) ? 'data' : null
  }

  /** The file's bytes, or `length` of them from `offset`, clamped to the file, in Node's memory. */
  private bytes(path: string, range: readonly [number, number] | null): Uint8Array {
    const fd = this.node('open', path, () => fs.openSync(path, 'r'))
    try {
      const st = this.node('fstat', path, () => fs.fstatSync(fd))
      if (st.isDirectory()) throw this.posix('EISDIR', 'read', path)
      const offset = Math.min(Math.max(range?.[0] ?? 0, 0), st.size)
      const wanted = range === null ? st.size - offset : Math.min(Math.max(range[1], 0), st.size - offset)
      const out = Buffer.alloc(wanted)
      const got = this.node('read', path, () => fs.readSync(fd, out, 0, wanted, offset))
      return out.subarray(0, got)
    } finally {
      fs.closeSync(fd)
    }
  }

  private put(path: unknown, data: unknown, flags: 'w' | 'a'): void {
    const at = this.place(path, 'open')
    const bytes = typeof data === 'string' ? Buffer.from(data, 'utf8') : bytesIn(data)
    if (bytes === null) throw this.v.error('TypeError', 'The data to write is text or bytes')
    const fd = this.node('open', at, () => fs.openSync(at, flags, 0o644))
    try {
      this.node('write', at, () => fs.writeSync(fd, bytes))
    } finally {
      fs.closeSync(fd)
    }
  }

  /** A node:fs call, its failure thrown as the Swift port words it, under the port's name for the call. */
  private node<T>(syscall: string, path: string, run: () => T, dest?: string): T {
    try {
      return run()
    } catch (err) {
      const code = (err as { code?: unknown }).code
      if (typeof code !== 'string' || !code.startsWith('E')) throw err
      throw this.posix(code, syscall, path, dest)
    }
  }

  /** A file error as the Swift port words it: `ENOENT: no such file or directory, open '/a/b'`. */
  private posix(code: string, syscall: string, path: string, dest?: string, detail?: string): Error {
    const known = code in REASONS
    const name = known ? code : 'UNKNOWN'
    const errno = -((constants.errno as Record<string, number | undefined>)[code] ?? 0)
    const message = `${name}: ${detail ?? REASONS[code] ?? 'unknown error'}, ${syscall} '${path}'${dest === undefined ? '' : ` -> '${dest}'`}`
    return this.v.error('Error', message, { errno, code: name, syscall, path, ...(dest === undefined ? {} : { dest }) })
  }
}

// --- __host ---------------------------------------------------------------------------

const LEVELS = new Set<string>(['debug', 'info', 'log', 'warn', 'error'] satisfies LogLevel[])

/** Any value as text, as `String(value)` gives it, which the Swift port reads a line's text with. */
const textOf = (value: unknown): string => Reflect.apply<undefined, [unknown], string>(String, undefined, [value])

/** `__host` on Node's clocks, random bytes and node:crypto; each line logged is kept as `level: text`. */
class ReferenceHost implements HostPort {
  constructor(
    private readonly v: Values,
    readonly logged: string[],
  ) {}

  now(): number {
    return Math.floor(Date.now())
  }

  /** Node's clock that only moves forward; it starts at the process's start, where the phone's starts at the system's. */
  monotonic(): number {
    return performance.now()
  }

  random(count: unknown): Uint8Array {
    const n = this.v.integer(count, "random's count")
    if (n < 0 || n > 65_536) throw this.v.error('RangeError', "random's count must be from 0 to 65,536")
    return this.v.bytes(randomBytes(n))
  }

  log(text: unknown, level?: unknown): void {
    const named = typeof level === 'string' && LEVELS.has(level) ? level : 'log'
    this.logged.push(`${named}: ${textOf(text)}`)
  }

  digest(algorithm: unknown, data: unknown): Uint8Array {
    const name = String(algorithm)
    if (name !== 'sha1' && name !== 'sha256') throw this.v.error('RangeError', "digest's algorithm must be sha1 or sha256")
    const bytes = bytesIn(data)
    if (bytes === null) throw this.v.error('TypeError', "digest's data must be bytes")
    return this.v.bytes(createHash(name).update(bytes).digest())
  }
}

export interface PhoneHost extends HostGlobals {
  /** The lines the engine logged, each as `level: text`. */
  logged: string[]
}

/** The globals of the phone's host on a workspace folder and a data folder, making values in `realm` (the engine's, this one's by default). */
export function phoneHost(roots: FileRoots, realm: Realm = globalThis): PhoneHost {
  const values = new Values(realm)
  const logged: string[] = []
  return { __sqlite: new ReferenceSqlite(values), __fs: new ReferenceFiles(roots, values), __host: new ReferenceHost(values, logged), logged }
}
