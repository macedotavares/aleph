// Code in the shapes the rules allow. A run over this file reports nothing.

interface Db {
  prepare(sql: string): { get(value?: unknown): unknown }
}
declare const db: Db
declare function placeholders(n: number, separator?: string): string
declare function quoteIdent(name: string): string

const TABLE = 'blocks'
const WATCHED = ['blocks', 'placements'] as const
const COLUMNS = `id, ${TABLE}_kind`

/** A builder: its parameter is named in the text, so only a checked argument makes the call checked. */
function owned(column: string, id = '?'): string {
  return `${column} = ${id}`
}

export function clean(run: () => void, keys: string[]): number {
  try {
    run()
  } catch (error) {
    console.error('run failed', error)
  }
  try {
    run()
  } catch (error) {
    throw new Error('run failed', { cause: error })
  }
  try {
    run()
  } catch {
    // why: nothing was started, so there is nothing to undo; the caller tries again.
  }
  // SQL joined from fixed fragments, one chosen by a condition, holds no value.
  db.prepare('SELECT 1 ' + (keys.length > 0 ? 'WHERE 1' : ''))
  const select = db.prepare('SELECT ? AS value')
  for (const key of keys) select.get(key)
  // The list a for...of walks is read once, before the first row.
  for (const row of [db.prepare('SELECT 1').get()]) select.get(row)
  // Parts the rule checks: typed constants and unions, placeholders(n), quoteIdent, lists of them, a builder given literals.
  const deletes = WATCHED.map((table) => `DELETE FROM ${table} WHERE ${owned('block_id', "'x'")}`)
  db.prepare(deletes.join('; '))
  db.prepare(`DELETE FROM ${WATCHED[0]}`)
  db.prepare(`SELECT ${COLUMNS} FROM ${TABLE} WHERE id IN (${placeholders(keys.length)}) AND ${owned('id')}`)
  db.prepare(`INSERT INTO t (${keys.map(quoteIdent).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`)
  db.prepare(`UPDATE t SET ${keys.map((k) => `${quoteIdent(k)} = @${quoteIdent(k)}`).join(', ')}`)
  db.prepare(`SELECT 1 LIMIT ${keys.length + 1}`)
  return keys.length
}
