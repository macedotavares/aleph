// The load the app runs: the org file's text, and the trash file's (EA4),
// with the template broadcast `load.ts` takes injected. The session, the
// backlog script and the load version's guard all load through it, so each
// builds what the others do.

import type { Database } from 'better-sqlite3'
import { syncTagTemplate } from '../services/blocks.js'
import { loadWorkspace } from './load.js'

/** Load `content` into `db`; a past version, read for History, has no trash text. */
export function loadFiles(db: Database, content: string, trash?: string, now?: number): void {
  loadWorkspace(db, content, {
    // The broadcast runs inside the load, so signalling the flusher from it
    // would be redundant: the open writes the file straight after.
    syncTagTemplate: (dd, tag, at) => syncTagTemplate({ db: dd, requestOrgSync: () => {} }, tag, at),
    ...(trash === undefined ? {} : { trash }),
    ...(now === undefined ? {} : { now }),
  })
}
