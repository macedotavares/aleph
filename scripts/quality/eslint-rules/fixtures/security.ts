// Seeded violations of the rules for Aleph's own risks: SQL built from
// strings, an address handed to the operating system unchecked, text put in
// as markup, a statement prepared in a loop.

interface Db {
  prepare(sql: string): { get(value?: unknown): unknown }
  exec(sql: string): void
}
declare const db: Db
declare const shell: { openExternal(url: string): Promise<void> }
declare const element: { innerHTML: string; insertAdjacentHTML(where: string, html: string): void }

/** A builder of SQL: checked only when the call gives it a checked argument. */
function where(column: string): string {
  return `WHERE ${column} = 1`
}

export function risky(table: string, url: string, html: string, keys: string[]): void {
  // seed: aleph/no-sql-interpolation
  db.prepare(`SELECT * FROM ${table}`)
  // seed: aleph/no-sql-interpolation
  db.exec('DELETE FROM ' + table)
  // seed: aleph/no-sql-interpolation
  db.prepare(`SELECT ${keys.join(', ')} FROM blocks`)
  // seed: aleph/no-sql-interpolation
  db.prepare(`SELECT 1 ${where(table)}`)
  // seed: aleph/no-sql-interpolation
  db.prepare(`INSERT INTO t (${keys.map((k) => `${k} = 1`).join(', ')}) VALUES (1)`)
  // seed: aleph/no-open-external
  void shell.openExternal(url)
  // seed: no-unsanitized/property
  element.innerHTML = html
  // seed: no-unsanitized/method
  element.insertAdjacentHTML('beforeend', html)
  for (const key of keys) {
    // seed: aleph/no-prepare-in-loop
    db.prepare('SELECT ?').get(key)
  }
  // seed: aleph/no-prepare-in-loop
  keys.forEach((key) => db.prepare('SELECT ?').get(key))
}
