// A temp index, loaded with a text, for the length of one test body (MA16 of
// the test audit): the folder is made, the index opened and the text loaded;
// `fn` gets its ctx; the index is closed and the folder removed when `fn`
// returns, or, for an async `fn`, when its promise settles.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../electron/main/db/index.js'
import { loadWorkspace } from '../electron/main/org-sync/load.js'
import type { Ctx } from '../electron/main/services/context.js'

/** `text` loaded into a fresh index; null leaves the index as a new one is. */
export function withIndex<T>(text: string | null, fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-test-'))
  const db = openDatabase(dir)
  const done = () => {
    try {
      db.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  let out: T
  try {
    if (text !== null) loadWorkspace(db, text)
    out = fn({ db, requestOrgSync: () => {} })
  } catch (err) {
    done()
    throw err
  }
  if (out instanceof Promise) return out.finally(done) as T
  done()
  return out
}
