// Helpers for tests that read the org file Aleph writes.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

export { withoutPropertyDrawers } from '../../../test-support/org-text.js'

/** Load `text` into a fresh index and write it back. */
export function reserialize(text: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-reserialize-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, text)
      return serializeWorkspace(db)
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
