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

export function risky(table: string, url: string, html: string, keys: string[]): void {
  // seed: aleph/no-sql-interpolation
  db.prepare(`SELECT * FROM ${table}`)
  // seed: aleph/no-sql-interpolation
  db.exec('DELETE FROM ' + table)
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
