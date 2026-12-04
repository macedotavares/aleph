// A load rests the triggers that keep a derived table as the writes come,
// and fills the table once its rows are in (`org-sync/load.ts`): run for each
// row the load writes, they would cost it seconds (the links' 2.5 s of a
// 16.5 s load at 100,000 blocks, 2026-10-23). Each table's module names its
// triggers and adds what its own putting back needs.

import type { Database } from 'better-sqlite3'

/** `DROP TRIGGER` for a trigger the schema holds; a name that is no plain identifier throws. */
function dropTrigger(name: string): string {
  if (!/^\w+$/u.test(name)) throw new Error(`Not a trigger's name: ${name}`)
  return `DROP TRIGGER ${name}`
}

/** The triggers whose names match `glob` taken off; the function puts them back, as they were. */
export function restTriggers(db: Database, glob: string): () => void {
  const triggers = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name GLOB ?").all(glob) as Array<{ name: string; sql: string }>
  for (const t of triggers) db.exec(dropTrigger(t.name))
  return () => {
    for (const t of triggers) db.exec(t.sql)
  }
}
