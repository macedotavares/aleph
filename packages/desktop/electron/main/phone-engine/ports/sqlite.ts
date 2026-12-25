// better-sqlite3 on the phone (M6, docs/plans/m6-phone-peer.md, step 4): the
// surface the engine's files call (`prepare` and a statement's `run`, `get`,
// `all`, `iterate`, `pluck` and `raw`; `exec`, `pragma`, `function`,
// `transaction` with its nesting, `close`, `open`, `inTransaction`) over the
// system's SQLite, which the host gives as `__sqlite`. The bundle puts this
// module where the engine imports `better-sqlite3`.
//
// A statement crosses to the host once a call: `run` and `all` each in one
// call, `get` as an `all` of one row, and `iterate` in batches, so a row costs
// no crossing of its own. Values cross as JSON's, with blobs as array buffers
// (decision 8). An integer past 2^53 crosses as its decimal text both ways:
// the engine's tables hold none (a peer id is text), and better-sqlite3 would
// have read it as a number that lost its last digits.

import { hostBytes, hostGlobal } from './host.js'
import { Buffer } from './node-buffer.js'

type SqlValue = null | number | string | ArrayBuffer

/** The SQLite port's calls this file makes (`SQLitePort.swift`, step 3). Each throws an Error with SQLite's message when SQLite fails. */
interface SqlitePort {
  /** A connection to the database at `path` (`:memory:` for one in memory), made when missing unless `mustExist`. */
  open(path: string, readonly: boolean, mustExist: boolean): number
  /** The connection closed, its statements let go. */
  close(db: number): void
  /** Every statement of `sql`, run in turn. */
  exec(db: number, sql: string): void
  /** A statement: its result's column names (none for one that returns no rows) and its parameters, each by its name with its mark (`:a`, `@a`, `$a`, `?3`) or `''` for a bare `?`. */
  prepare(db: number, sql: string): { id: number; columns: string[]; parameters: string[] }
  /** Reset, bound to `values` in order, stepped to its end, reset: the rows it changed and the last row id inserted. */
  run(stmt: number, values: SqlValue[]): [changes: number, lastInsertRowid: number | string]
  /** Reset, bound, up to `max` rows read (0: every row), reset: each row its columns' values in order. */
  all(stmt: number, values: SqlValue[], max: number): SqlValue[][]
  /** Reset and bound, the start of an iteration. */
  bind(stmt: number, values: SqlValue[]): void
  /** Up to `max` more rows; fewer than `max` is the end, and the statement is reset. */
  next(stmt: number, max: number): SqlValue[][]
  /** Back to its start, its rows let go. */
  reset(stmt: number): void
  /** Let go; nothing when its connection's close already did. */
  finalize(stmt: number): void
  /** Whether the connection is inside a transaction. */
  inTransaction(db: number): boolean
  /** An SQL function: `argc` arguments (-1 for any number), called back while a statement runs; an exception it throws fails that statement. */
  function(db: number, name: string, argc: number, deterministic: boolean, fn: (...args: SqlValue[]) => SqlValue): void
}

const port = (): SqlitePort => hostGlobal('__sqlite') as SqlitePort

/** Rows an iteration takes from the host at a time. */
const BATCH = 256

/** better-sqlite3's own name for the savepoint of a nested transaction. */
const SAVEPOINT = '`\t_bs3.\t`'

type Row = Record<string, unknown>

/** An exception an SQL function threw, held while the statement that called it fails, and thrown in place of the host's error. */
let thrownInFunction: unknown = undefined

/** A host call that runs SQL: an exception from an SQL function inside it is thrown as it was thrown. */
function running<T>(call: () => T): T {
  thrownInFunction = undefined
  try {
    return call()
  } catch (err) {
    const own = thrownInFunction
    thrownInFunction = undefined
    throw own ?? err
  }
}

function toHost(value: unknown): SqlValue {
  if (value === null || value === undefined) return null
  if (typeof value === 'number' || typeof value === 'string') return value
  if (typeof value === 'bigint') return value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : value.toString()
  if (value instanceof Uint8Array) return hostBytes(value)
  if (value instanceof ArrayBuffer) return value
  throw new TypeError('SQLite3 can only bind numbers, strings, bigints, buffers, and null')
}

function fromHost(value: SqlValue): unknown {
  return value instanceof ArrayBuffer ? Buffer.from(value) : value
}

function isNamed(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/** The values for a statement's parameters from a call's arguments, as better-sqlite3 reads them: arrays spread, one object of named values. */
function valuesFor(parameters: readonly string[], args: readonly unknown[]): SqlValue[] {
  const positional: unknown[] = []
  let named: Record<string, unknown> | null = null
  for (const arg of args) {
    if (Array.isArray(arg)) positional.push(...(arg as unknown[]))
    else if (!isNamed(arg)) positional.push(arg)
    else if (named === null) named = arg
    else throw new TypeError('You cannot specify named parameters in two different objects')
  }
  let at = 0
  const values = parameters.map((name) => {
    if (name === '' || name.startsWith('?')) {
      if (at >= positional.length) throw new RangeError('Too few parameter values were provided')
      return toHost(positional[at++])
    }
    const key = name.slice(1)
    if (named === null || !(key in named)) throw new RangeError(`Missing named parameter "${key}"`)
    return toHost(named[key])
  })
  if (at < positional.length) throw new RangeError('Too many parameter values were provided')
  return values
}

const finalizers =
  typeof FinalizationRegistry === 'function'
    ? new FinalizationRegistry<{ id: number; db: Database }>(({ id, db }) => {
        if (db.open) port().finalize(id)
      })
    : null

class Statement {
  readonly source: string
  readonly reader: boolean
  private readonly id: number
  private readonly names: string[]
  private readonly parameters: string[]
  private shape: 'object' | 'pluck' | 'raw' = 'object'
  /** An iteration is under way. */
  private busy = false

  constructor(
    readonly database: Database,
    sql: string,
  ) {
    this.source = sql
    const made = port().prepare(database.handle(), sql)
    this.id = made.id
    this.names = made.columns
    this.parameters = made.parameters
    this.reader = made.columns.length > 0
    finalizers?.register(this, { id: made.id, db: database })
  }

  pluck(on = true): this {
    this.mustRead('pluck')
    this.shape = on ? 'pluck' : 'object'
    return this
  }

  raw(on = true): this {
    this.mustRead('raw')
    this.shape = on ? 'raw' : 'object'
    return this
  }

  run(...args: unknown[]): { changes: number; lastInsertRowid: number | string } {
    const values = this.ready(args)
    const [changes, lastInsertRowid] = running(() => port().run(this.id, values))
    return { changes, lastInsertRowid }
  }

  get(...args: unknown[]): unknown {
    this.mustRead('get')
    const values = this.ready(args)
    const [row] = running(() => port().all(this.id, values, 1))
    return row === undefined ? undefined : this.shaped(row)
  }

  all(...args: unknown[]): unknown[] {
    this.mustRead('all')
    const values = this.ready(args)
    return running(() => port().all(this.id, values, 0)).map((row) => this.shaped(row))
  }

  *iterate(...args: unknown[]): Generator<unknown, void, undefined> {
    this.mustRead('iterate')
    const values = this.ready(args)
    this.busy = true
    let done = false
    try {
      running(() => {
        port().bind(this.id, values)
      })
      while (!done) {
        const rows = running(() => port().next(this.id, BATCH))
        done = rows.length < BATCH
        for (const row of rows) yield this.shaped(row)
      }
    } finally {
      this.busy = false
      // Left before its end: its rows are let go, as better-sqlite3's iterator's return does.
      if (!done && this.database.open) port().reset(this.id)
    }
  }

  private mustRead(call: string): void {
    if (!this.reader) throw new TypeError(`The ${call}() method is only for statements that return data`)
  }

  /** The values for a call, once the statement and its connection can take one. */
  private ready(args: readonly unknown[]): SqlValue[] {
    if (!this.database.open) throw new TypeError('The database connection is not open')
    if (this.busy) throw new TypeError('This statement is busy executing a query')
    return valuesFor(this.parameters, args)
  }

  private shaped(row: SqlValue[]): unknown {
    if (this.shape === 'pluck') return fromHost(row[0] ?? null)
    if (this.shape === 'raw') return row.map(fromHost)
    const out: Row = {}
    this.names.forEach((name, i) => {
      out[name] = fromHost(row[i] ?? null)
    })
    return out
  }
}

type Transaction<A extends unknown[], R> = ((...args: A) => R) & {
  default: (...args: A) => R
  deferred: (...args: A) => R
  immediate: (...args: A) => R
  exclusive: (...args: A) => R
  database: Database
}

export default class Database {
  readonly name: string
  readonly memory: boolean
  readonly readonly: boolean
  open = true
  private readonly db: number

  constructor(path = '', options: { readonly?: boolean; fileMustExist?: boolean; timeout?: number } = {}) {
    this.name = path
    this.memory = path === ':memory:' || path === ''
    this.readonly = options.readonly === true
    this.db = port().open(path === '' ? ':memory:' : path, this.readonly, options.fileMustExist === true)
  }

  /** The host's number for this connection, while it is open. */
  handle(): number {
    if (!this.open) throw new TypeError('The database connection is not open')
    return this.db
  }

  get inTransaction(): boolean {
    return this.open && port().inTransaction(this.db)
  }

  prepare(sql: string): Statement {
    return new Statement(this, sql)
  }

  exec(sql: string): this {
    const db = this.handle()
    running(() => {
      port().exec(db, sql)
    })
    return this
  }

  pragma(source: string, options: { simple?: boolean } = {}): unknown {
    const stmt = new Statement(this, `PRAGMA ${source}`)
    if (!stmt.reader) {
      stmt.run()
      return options.simple === true ? undefined : []
    }
    return options.simple === true ? stmt.pluck().get() : stmt.all()
  }

  function(name: string, options: { deterministic?: boolean; varargs?: boolean } | ((...args: never[]) => unknown), fn?: (...args: never[]) => unknown): this {
    const body = typeof options === 'function' ? options : fn
    const opts = typeof options === 'function' ? {} : options
    if (body === undefined) throw new TypeError('Expected last argument to be a function')
    const call = body as (...args: unknown[]) => unknown
    const argc = opts.varargs === true ? -1 : body.length
    port().function(this.handle(), name, argc, opts.deterministic === true, (...args: SqlValue[]) => {
      try {
        const out = call(...args.map(fromHost))
        if (typeof out === 'boolean' || (typeof out === 'object' && out !== null && !(out instanceof Uint8Array))) {
          throw new TypeError(`User-defined function ${name}() returned an invalid value`)
        }
        return toHost(out)
      } catch (err) {
        thrownInFunction = err
        throw err
      }
    })
    return this
  }

  transaction<A extends unknown[], R>(fn: (...args: A) => R): Transaction<A, R> {
    const make =
      (begin: string) =>
      (...args: A): R => {
        const nested = this.inTransaction
        this.exec(nested ? `SAVEPOINT ${SAVEPOINT}` : begin)
        try {
          const out = fn(...args)
          if (out instanceof Promise) throw new TypeError('Transaction function cannot return a promise')
          this.exec(nested ? `RELEASE ${SAVEPOINT}` : 'COMMIT')
          return out
        } catch (err) {
          if (this.inTransaction) this.exec(nested ? `ROLLBACK TO ${SAVEPOINT}; RELEASE ${SAVEPOINT}` : 'ROLLBACK')
          throw err
        }
      }
    const variants = { default: make('BEGIN'), deferred: make('BEGIN DEFERRED'), immediate: make('BEGIN IMMEDIATE'), exclusive: make('BEGIN EXCLUSIVE') }
    for (const v of Object.values(variants)) Object.assign(v, variants, { database: this })
    return variants.default as Transaction<A, R>
  }

  close(): this {
    if (this.open) {
      this.open = false
      port().close(this.db)
    }
    return this
  }
}
