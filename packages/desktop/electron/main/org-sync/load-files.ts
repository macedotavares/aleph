// The load the app runs: the org file's text, and the trash file's (EA4),
// with the template broadcast `load.ts` takes injected. The session, the
// backlog script and the load version's guard all load through it, so each
// builds what the others do; a reload by heading takes the same broadcast.

import type { Database } from 'better-sqlite3'
import { syncTagTemplate } from '../services/blocks.js'
import { loadWorkspace } from './load.js'

/**
 * The template broadcast a load runs. Signalling the flusher from it would be
 * redundant: the open writes the file straight after, and a reload saves.
 */
export const loadBroadcast = (db: Database, tag: string, now: number): void =>
  syncTagTemplate({ db, requestOrgSync: () => {} }, tag, now)

/**
 * Load `content` into `db`, its times read in the workspace's home zone,
 * `zone` (docs/plans/home-time-zone.md); a past version, read for History,
 * has no trash text.
 */
export function loadFiles(db: Database, content: string, opts: { zone: string; trash?: string; now?: number; graph?: boolean; days?: boolean }): void {
  loadWorkspace(db, content, { syncTagTemplate: loadBroadcast, ...opts })
}
