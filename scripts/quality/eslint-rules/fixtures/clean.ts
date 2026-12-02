// Code in the shapes the rules allow. A run over this file reports nothing.

interface Db {
  prepare(sql: string): { get(value?: unknown): unknown }
}
declare const db: Db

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
  return keys.length
}
