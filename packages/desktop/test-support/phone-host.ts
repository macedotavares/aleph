// The phone's host as Node can give it (M6, docs/plans/m6-phone-peer.md,
// step 4): `__sqlite` on better-sqlite3, `__fs` on node:fs held to its two
// roots, `__host` on Node's clocks and random bytes. The ports'
// tests run the ports, and the whole bundle in a bare context, against it,
// so it is the interface the Swift host (step 3) gives, written as code:
// each call answers what `SQLitePort.swift`, `FilePort.swift` and
// `HostPort.swift` answer.

import Database from 'better-sqlite3'
import { appendFileSync, closeSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { sep } from 'node:path'

type SqlValue = null | number | string | ArrayBuffer

const copied = (bytes: Uint8Array): ArrayBuffer => new Uint8Array(bytes).buffer

function toHost(value: unknown): SqlValue {
  if (value instanceof Uint8Array) return copied(value)
  if (typeof value === 'bigint') return value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : value.toString()
  return value as SqlValue
}

const fromHost = (value: SqlValue): unknown => (value instanceof ArrayBuffer ? Buffer.from(value) : value)

/**
 * A statement's parameters as SQLite numbers them, each by its name with its
 * mark, `''` for a bare `?`: read past strings, quoted names and comments.
 */
export function parametersOf(sql: string): string[] {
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

interface HostStatement {
  db: number
  stmt: Database.Statement
  parameters: string[]
  rows: Iterator<unknown[]> | null
}

/** `__sqlite`, on better-sqlite3. */
function sqlitePort(): object {
  const dbs = new Map<number, Database.Database>()
  const stmts = new Map<number, HostStatement>()
  let next = 1
  const db = (id: number) => {
    const found = dbs.get(id)
    if (found === undefined) throw new Error(`no database ${String(id)}`)
    return found
  }
  const st = (id: number) => {
    const found = stmts.get(id)
    if (found === undefined) throw new Error(`no statement ${String(id)}`)
    return found
  }
  // better-sqlite3 takes a bare `?` by position and a named one from an object.
  const args = (s: HostStatement, values: SqlValue[]): unknown[] => {
    const positional: unknown[] = []
    const named: Record<string, unknown> = {}
    s.parameters.forEach((name, i) => {
      const v = fromHost(values[i] ?? null)
      if (name === '' || name.startsWith('?')) positional.push(v)
      else named[name.slice(1)] = v
    })
    return Object.keys(named).length > 0 ? [...positional, named] : positional
  }
  const stop = (s: HostStatement) => {
    s.rows?.return?.()
    s.rows = null
  }
  const take = (s: HostStatement, max: number): SqlValue[][] => {
    const out: SqlValue[][] = []
    while (s.rows !== null && (max === 0 || out.length < max)) {
      const r = s.rows.next()
      if (r.done === true) s.rows = null
      else out.push(r.value.map(toHost))
    }
    if (out.length < max) stop(s)
    return out
  }
  return {
    open: (path: string, readonly: boolean, mustExist: boolean) => {
      const id = next++
      dbs.set(id, new Database(path, { readonly, fileMustExist: mustExist }))
      return id
    },
    close: (id: number) => {
      for (const [k, s] of stmts) if (s.db === id) stmts.delete(k)
      db(id).close()
      dbs.delete(id)
    },
    exec: (id: number, sql: string) => {
      db(id).exec(sql)
    },
    prepare: (id: number, sql: string) => {
      const stmt = db(id).prepare(sql)
      if (stmt.reader) stmt.raw(true).safeIntegers(true)
      const made: HostStatement = { db: id, stmt, parameters: parametersOf(sql), rows: null }
      const sid = next++
      stmts.set(sid, made)
      return { id: sid, columns: stmt.reader ? stmt.columns().map((c) => c.name) : [], parameters: made.parameters }
    },
    run: (id: number, values: SqlValue[]) => {
      const s = st(id)
      stop(s)
      const r = s.stmt.run(...args(s, values))
      return [r.changes, toHost(r.lastInsertRowid)]
    },
    all: (id: number, values: SqlValue[], max: number) => {
      const s = st(id)
      stop(s)
      s.rows = s.stmt.iterate(...args(s, values)) as Iterator<unknown[]>
      const rows = take(s, max)
      stop(s)
      return rows
    },
    bind: (id: number, values: SqlValue[]) => {
      const s = st(id)
      stop(s)
      s.rows = s.stmt.iterate(...args(s, values)) as Iterator<unknown[]>
    },
    next: (id: number, max: number) => take(st(id), max),
    reset: (id: number) => {
      stop(st(id))
    },
    finalize: (id: number) => {
      const s = stmts.get(id)
      if (s !== undefined) stop(s)
      stmts.delete(id)
    },
    inTransaction: (id: number) => db(id).inTransaction,
    function: (id: number, name: string, argc: number, deterministic: boolean, fn: (...a: SqlValue[]) => SqlValue) => {
      const call = (...a: unknown[]) => fromHost(fn(...a.map(toHost)))
      if (argc >= 0) Object.defineProperty(call, 'length', { value: argc })
      db(id).function(name, { deterministic, varargs: argc < 0 }, call)
    },
  }
}

/** `__fs`, on node:fs, refusing a path outside its two roots as the phone's does. */
function filePort(roots: { folder: string; data: string }): object {
  const inside = (path: string): string => {
    const ok = [roots.folder, roots.data].some((r) => path === r || path.startsWith(r.endsWith(sep) ? r : r + sep))
    if (!ok) throw Object.assign(new Error(`EACCES: outside the phone's two folders, ${path}`), { code: 'EACCES' })
    return path
  }
  return {
    roots: () => roots,
    stat: (path: string) => {
      const s = statSync(inside(path), { throwIfNoEntry: false })
      return s === undefined ? null : { size: s.size, mtimeMs: s.mtimeMs, directory: s.isDirectory() }
    },
    read: (path: string, offset?: number, length?: number) => {
      if (offset === undefined) return copied(readFileSync(inside(path)))
      const fd = openSync(inside(path), 'r')
      try {
        const out = Buffer.alloc(length ?? statSync(path).size - offset)
        return copied(out.subarray(0, readSync(fd, out, 0, out.length, offset)))
      } finally {
        closeSync(fd)
      }
    },
    write: (path: string, bytes: ArrayBuffer) => {
      writeFileSync(inside(path), new Uint8Array(bytes))
    },
    append: (path: string, bytes: ArrayBuffer) => {
      appendFileSync(inside(path), new Uint8Array(bytes))
    },
    list: (path: string) => readdirSync(inside(path), { withFileTypes: true }).map((d) => ({ name: d.name, directory: d.isDirectory() })),
    rename: (from: string, to: string) => {
      renameSync(inside(from), inside(to))
    },
    remove: (path: string) => {
      rmSync(inside(path), { recursive: true, force: true })
    },
    mkdir: (path: string) => {
      mkdirSync(inside(path), { recursive: true })
    },
  }
}

export interface PhoneHost {
  __sqlite: object
  __fs: object
  __host: object
  /** The lines the engine logged, each with its level. */
  logged: string[]
}

/** The three globals of the phone's host, on a workspace folder and a data folder. */
export function phoneHost(roots: { folder: string; data: string }): PhoneHost {
  const logged: string[] = []
  return {
    __sqlite: sqlitePort(),
    __fs: filePort(roots),
    __host: {
      monotonic: () => performance.now(),
      random: (n: number) => copied(randomBytes(n)),
      log: (level: string, line: string) => logged.push(`${level}: ${line}`),
    },
    logged,
  }
}
