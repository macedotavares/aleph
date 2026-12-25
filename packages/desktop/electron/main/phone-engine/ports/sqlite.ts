// better-sqlite3 on the phone (M6, docs/plans/m6-phone-peer.md, step 4): the
// surface the engine's files call (`prepare` and a statement's `run`, `get`,
// `all`, `iterate`, `pluck` and `raw`; `exec`, `pragma`, `function`,
// `transaction` with its nesting, `close`, `open`, `inTransaction`) over the
// system's SQLite, which the host gives as `__sqlite` (`host-interface.ts`).
// The bundle puts this module where the engine imports `better-sqlite3`.
//
// The host's calls mirror better-sqlite3's own: `run`, `get` and `all` are
// one call each, and an iteration is a `step` and a `row` for each row. The
// host converts values as better-sqlite3 does and throws its errors with its
// messages, so this file adds only what better-sqlite3 decides above SQLite:
// how a call's arguments become the statement's values, the row's shape, the
// locks an open iteration holds, and transactions. One difference stays: a
// blob reads as a Uint8Array, where better-sqlite3 gives a Buffer, since
// every reader in the engine takes it as bytes and a Buffer would cost each
// row a walk over its values.

import { hostGlobal } from './host.js'
import { RowShape, type SqlInput, type SqlRun, type SqlShaped, type SqlValue } from './host-interface.js'

const sqlite = () => hostGlobal('__sqlite')

/** better-sqlite3's own name for the savepoint of a nested transaction. */
const SAVEPOINT = '`\t_bs3.\t`'

const NO_VALUES: readonly SqlInput[] = Object.freeze([])

/** A plain object, as better-sqlite3 reads one (of any realm): its prototype is null or has none above it. */
function isPlain(value: object): boolean {
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === null || Object.getPrototypeOf(proto) === null
}

/** A statement's parameters as better-sqlite3 binds them: a bare `?` by position, any other by its name without its mark (`?3` as "3"). */
class Parameters {
  readonly count: number
  /** The places of the bare `?`s. */
  readonly anonymous: number[] = []
  /** The place and the key of each named one. */
  readonly named: Array<[at: number, key: string]> = []

  constructor(names: readonly string[]) {
    this.count = names.length
    names.forEach((name, at) => {
      if (name === '') this.anonymous.push(at)
      else this.named.push([at, name.slice(1)])
    })
  }

  /** The values in order, from a call's arguments as better-sqlite3 reads them: arrays spread, one plain object of named values, its errors in its words. */
  valuesFor(args: readonly unknown[]): readonly SqlInput[] {
    if (this.count === 0 && args.length === 0) return NO_VALUES
    const binding = new Binding(this)
    for (const arg of args) binding.take(arg)
    return binding.done()
  }
}

/** One call's values, bound as better-sqlite3's binder binds them. */
class Binding {
  private readonly values: SqlInput[]
  private next = 0
  private count = 0
  private object = false

  constructor(private readonly parameters: Parameters) {
    this.values = Array.from({ length: parameters.count }, () => undefined)
  }

  take(arg: unknown): void {
    if (Array.isArray(arg)) {
      for (const value of arg as unknown[]) this.anonymous(value)
      return
    }
    const isObject = typeof arg === 'object' && arg !== null && !ArrayBuffer.isView(arg) && !(arg instanceof ArrayBuffer)
    if (isObject && isPlain(arg)) this.named(arg as Record<string, unknown>)
    else if (isObject && this.parameters.named.length > 0) throw new TypeError('Named parameters can only be passed within plain objects')
    else this.anonymous(arg)
  }

  done(): readonly SqlInput[] {
    if (this.count >= this.parameters.count) return this.values
    throw !this.object && this.parameters.named.length > 0
      ? new TypeError('Missing named parameters')
      : new RangeError('Too few parameter values were provided')
  }

  private anonymous(value: unknown): void {
    const at = this.parameters.anonymous[this.next++]
    if (at === undefined) throw new RangeError('Too many parameter values were provided')
    // The host refuses a value it can't bind, with better-sqlite3's TypeError.
    this.values[at] = value as SqlInput
    this.count += 1
  }

  private named(object: Record<string, unknown>): void {
    if (this.object) throw new TypeError('You cannot specify named parameters in two different objects')
    this.object = true
    for (const [at, key] of this.parameters.named) {
      if (!Object.hasOwn(object, key)) throw new RangeError(`Missing named parameter "${key}"`)
      this.values[at] = object[key] as SqlInput
      this.count += 1
    }
  }
}

const finalizers =
  typeof FinalizationRegistry === 'function'
    ? new FinalizationRegistry<{ id: number; db: Database }>(({ id, db }) => {
        if (db.open) sqlite().finalize(id)
      })
    : null

/** An iteration's rows, read a step at a time: better-sqlite3's iterator, which locks its statement and its database's writes until it ends. */
class Rows implements IterableIterator<SqlShaped> {
  private open = true

  constructor(
    private readonly statement: Statement,
    private readonly id: number,
    private readonly shape: RowShape,
    private readonly ended: () => void,
  ) {}

  next(): IteratorResult<SqlShaped, undefined> {
    if (!this.open) return { done: true, value: undefined }
    const port = sqlite()
    try {
      if (port.step(this.id)) return { done: false, value: port.row(this.id, this.shape) }
    } catch (err) {
      this.end()
      throw err
    }
    this.end()
    return { done: true, value: undefined }
  }

  return(): IteratorResult<SqlShaped, undefined> {
    this.end()
    return { done: true, value: undefined }
  }

  [Symbol.iterator](): this {
    return this
  }

  private end(): void {
    if (!this.open) return
    this.open = false
    this.ended()
    if (this.statement.database.open) sqlite().reset(this.id)
  }
}

class Statement {
  readonly source: string
  readonly reader: boolean
  readonly readonly: boolean
  private readonly id: number
  private readonly parameters: Parameters
  private shape: RowShape = RowShape.object
  /** An iteration of this statement is under way. */
  private iterating = false

  constructor(
    readonly database: Database,
    sql: string,
  ) {
    const port = sqlite()
    this.source = sql
    this.id = port.prepare(database.handle(), sql)
    this.reader = port.columns(this.id).length > 0
    this.readonly = port.readonly(this.id)
    this.parameters = new Parameters(port.parameters(this.id))
    finalizers?.register(this, { id: this.id, db: database })
  }

  get busy(): boolean {
    return this.iterating
  }

  pluck(on = true): this {
    this.mustRead('pluck')
    this.shape = on ? RowShape.first : this.shape === RowShape.first ? RowShape.object : this.shape
    return this
  }

  raw(on = true): this {
    this.mustRead('raw')
    this.shape = on ? RowShape.array : this.shape === RowShape.array ? RowShape.object : this.shape
    return this
  }

  run(...args: unknown[]): SqlRun {
    return sqlite().run(this.id, this.ready(args, true))
  }

  get(...args: unknown[]): SqlShaped | undefined {
    this.mustRead('get')
    return sqlite().get(this.id, this.ready(args, false), this.shape)
  }

  all(...args: unknown[]): SqlShaped[] {
    this.mustRead('all')
    return sqlite().all(this.id, this.ready(args, false), this.shape)
  }

  iterate(...args: unknown[]): IterableIterator<SqlShaped> {
    this.mustRead('iterate')
    sqlite().bind(this.id, this.ready(args, false))
    this.iterating = true
    this.database.iterators += 1
    return new Rows(this, this.id, this.shape, () => {
      this.iterating = false
      this.database.iterators -= 1
    })
  }

  private mustRead(call: string): void {
    if (!this.reader) throw new TypeError(`The ${call}() method is only for statements that return data`)
  }

  /** The values for a call, once the statement and its connection can take one: a write waits for every iteration on the connection to end, as better-sqlite3's does. */
  private ready(args: readonly unknown[], writes: boolean): readonly SqlInput[] {
    if (!this.database.open) throw new TypeError('The database connection is not open')
    if (this.iterating) throw new TypeError('This statement is busy executing a query')
    if (writes) this.database.mustNotIterate()
    return this.parameters.valuesFor(args)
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
  /** The iterations under way on this connection. */
  iterators = 0
  private readonly db: number

  constructor(path = '', options: { readonly?: boolean; fileMustExist?: boolean; timeout?: number } = {}) {
    this.name = path
    this.memory = path === ':memory:' || path === ''
    this.readonly = options.readonly === true
    this.db = sqlite().open(path === '' ? ':memory:' : path, this.readonly, options.fileMustExist === true)
  }

  /** The host's handle for this connection, while it is open. */
  handle(): number {
    if (!this.open) throw new TypeError('The database connection is not open')
    return this.db
  }

  mustNotIterate(): void {
    if (this.iterators > 0) throw new TypeError('This database connection is busy executing a query')
  }

  get inTransaction(): boolean {
    return this.open && sqlite().inTransaction(this.db)
  }

  prepare(sql: string): Statement {
    return new Statement(this, sql)
  }

  exec(sql: string): this {
    const db = this.handle()
    this.mustNotIterate()
    sqlite().exec(db, sql)
    return this
  }

  pragma(source: string, options: { simple?: boolean } = {}): unknown {
    const stmt = new Statement(this, `PRAGMA ${source}`)
    // better-sqlite3 reads a pragma that returns no data as no rows.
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
    const argc = opts.varargs === true ? -1 : body.length
    sqlite().function(this.handle(), name, body as (...args: SqlValue[]) => SqlInput, argc, opts.deterministic === true)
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
      sqlite().close(this.db)
    }
    return this
  }
}
