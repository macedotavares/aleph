// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v19(db: Database): void {
  // V19/V20: what a property will accept as a value. The declaration
  // replaces an inference — whether the definition happens to have children.
  //
  // Probes rather than a body in V5's CREATE TABLE: rule §6 forbids editing
  // an existing migration, and a fresh database reaches this line too, so
  // the probe is what gives new and upgraded workspaces the same shape.
  //
  // The defaults ARE the migration. Every existing definition becomes
  // freeform + suggest, which is exactly what every property did before the
  // flags existed, so nothing changes behaviour on upgrade. A definition that
  // had acquired stray children stops being a constrained picker, which is
  // the correct outcome — nobody declared it constrained.
  addColumnIfMissing(
    db,
    'property_definitions',
    'values_mode',
    "ALTER TABLE property_definitions ADD COLUMN values_mode TEXT NOT NULL DEFAULT 'freeform';",
  )
}
