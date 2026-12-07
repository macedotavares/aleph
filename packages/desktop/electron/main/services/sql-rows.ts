// The read helpers: a statement's rows or its first column, through the
// statement cache (`db/statements.ts`), written once for the services that
// read the index by hand (docs/plans/split-blocks.md, The read helpers).
//
// rusqlite's `query_row(..., |row| row.get(0))` is a one-column fetch that
// yields `Option`/`Result`; the pluck reads give the same shape without
// repeating the prepare/pluck dance at every call site. Several of the
// SELECTs carried over from the Tauri port project two columns that share a
// name (`b.id` and `p.id`, `b.created_at` and `p.created_at`): an object-mode
// row would collapse them into one key, so a multi-column read runs in
// better-sqlite3's raw mode and is indexed positionally.

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { AppError } from './context.js'

/** Rows as positional arrays. */
export function rawAll(db: Database, sql: string, ...params: unknown[]): unknown[][] {
  return statement(db, sql, { raw: true }).all(...params) as unknown[][]
}

/** The first row as a positional array, or `undefined` when there is no row. */
export function rawGet(db: Database, sql: string, ...params: unknown[]): unknown[] | undefined {
  return statement(db, sql, { raw: true }).get(...params) as unknown[] | undefined
}

/** First column of the first row, or `undefined` when there is no row. */
export function pluckGet<T>(db: Database, sql: string, ...params: unknown[]): T | undefined {
  return statement(db, sql, { pluck: true }).get(...params) as T | undefined
}

/** First column of every row. */
export function pluckAll<T>(db: Database, sql: string, ...params: unknown[]): T[] {
  return statement(db, sql, { pluck: true }).all(...params) as T[]
}

/** A count query that swallows failures, standing in for `.unwrap_or(0)`. */
export function countOr(db: Database, fallback: number, sql: string, ...params: unknown[]): number {
  try {
    return pluckGet<number>(db, sql, ...params) ?? fallback
  } catch {
    return fallback // why: the Rust's `.unwrap_or(0)`: a fixed statement fails only when the index does, which the call's other statements throw on.
  }
}

/** Stands in for rusqlite's `?` on a `query_row` that found nothing. */
export function requireRow<T>(row: T | undefined): T {
  if (row === undefined) {
    throw new AppError('Database', 'Query returned no rows')
  }
  return row
}
