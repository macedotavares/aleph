// What a transaction may remember: one object for each write transaction of
// an index's connection, which a service keeps an answer by for as long as
// the transaction stands (`services/shared-guard.ts` asks once a transaction
// whether the workspace shares a node).
//
// An answer read inside a transaction stays true until it ends. The index is
// in WAL mode: from its first read, a transaction reads one snapshot of the
// index, and what another connection commits meanwhile (a load in the jobs
// process, a worker) reaches this one at its next transaction. So an answer
// kept by the transaction's object is the one a second read would give,
// whatever the other connections do; only this connection's own writes can
// change it, and whoever makes those drops what it kept. An answer kept
// across transactions has no such rule, which is why none is kept there:
// outside a transaction `unitOf` gives null, and the caller reads again.
//
// The object is made when the connection enters its outermost
// `db.transaction` callback and dropped when that callback returns, before
// the commit. `countTransactions` wraps the callback at the one place every
// index connection is made (`./index.ts`). The write line, which holds one
// transaction open across tasks with a `BEGIN` of its own
// (`services/write-line.ts`), holds a unit by hand for as long (`holdUnit`).
// A `db.transaction` nested in either is a savepoint of the same transaction
// and keeps the same object.

import type { Database } from 'better-sqlite3'

interface Units {
  depth: number
  unit: object | null
}

const counted = new WeakMap<Database, Units>()

function enter(units: Units): void {
  if (units.depth++ === 0) units.unit = {}
}

function leave(units: Units): void {
  if (--units.depth === 0) units.unit = null
}

/**
 * Has `db` tell its transactions apart: from here on each outermost
 * `db.transaction` call runs as a unit. The callback alone is wrapped, so the
 * function `db.transaction` returns, with its `deferred`, `immediate` and
 * `exclusive` forms, is the library's own.
 */
export function countTransactions(db: Database): void {
  if (counted.has(db)) return
  const units: Units = { depth: 0, unit: null }
  counted.set(db, units)
  const transaction = db.transaction.bind(db) as (fn: (...args: unknown[]) => unknown) => unknown
  db.transaction = ((fn: (...args: unknown[]) => unknown) =>
    transaction(function (this: unknown, ...args: unknown[]): unknown {
      enter(units)
      try {
        return fn.apply(this, args)
      } finally {
        leave(units)
      }
    })) as Database['transaction']
}

/**
 * A unit held by hand over a transaction begun with a `BEGIN` of the
 * caller's own, from just after it to just before its `COMMIT` or
 * `ROLLBACK`: the function it answers lets the unit go, once. On a
 * connection that counts no transactions it holds nothing.
 */
export function holdUnit(db: Database): () => void {
  const units = counted.get(db)
  if (units === undefined) return () => {}
  enter(units)
  let held = true
  return () => {
    if (!held) return
    held = false
    leave(units)
  }
}

/**
 * The object of the transaction `db` is in, the same one from the
 * transaction's start to its end; null outside a transaction, and on a
 * connection that counts none. Keep an answer in a `WeakMap` by it: the
 * answer goes when the transaction does.
 */
export function unitOf(db: Database): object | null {
  const units = counted.get(db)
  return units !== undefined && units.depth > 0 && db.inTransaction ? units.unit : null
}
