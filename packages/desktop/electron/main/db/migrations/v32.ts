import type { Database } from 'better-sqlite3'

// Where a block came from (docs/plans/mcp-and-api.md, F6): `pasted`,
// `phone`, `mcp <app>`, each with `, edited` once you edited it; null for a
// block you typed. And the app that last changed a block you wrote, until
// your next edit. Written to the drawer as `:ORIGIN:` and `:CHANGED_BY:`.
export function v32(db: Database): void {
  db.exec('ALTER TABLE blocks ADD COLUMN origin TEXT')
  db.exec('ALTER TABLE blocks ADD COLUMN changed_by TEXT')
}
