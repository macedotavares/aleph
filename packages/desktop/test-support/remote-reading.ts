// What the tests of reading another person's node share (the N5 plan's step
// 6): a cache in a temp folder of its own, and a reader whose requests go through
// a `send` the test can aim, so that a public domain no network holds can stand
// for a proxy on this computer.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Database } from 'better-sqlite3'
import { remoteClientOf } from '../electron/main/remote/client.js'
import type { Reader } from '../electron/main/remote/read.js'
import { openRemoteDb } from '../electron/main/remote/store.js'

export interface TestCache {
  db: Database
  /** Closes the cache and removes its folder. */
  close(): void
}

/** A remote.db in a temp folder of its own. */
export function openTestCache(): TestCache {
  const dir = mkdtempSync(path.join(tmpdir(), 'aleph-remote-read-'))
  const db = openRemoteDb(dir)
  return {
    db,
    close(): void {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

/** The address a request goes to once `aimed` has taken each of its domains to the origin given. */
function aim(input: string | URL | Request, aimed: Readonly<Record<string, string>>): string {
  const url = new URL(input instanceof Request ? input.url : input.toString())
  const to = aimed[url.host]
  return to === undefined ? url.href : `${to}${url.pathname}${url.search}`
}

/** A `fetch` that sends each request to a domain of `aimed` to its origin. */
export function aimedFetch(aimed: Readonly<Record<string, string>> = {}): typeof fetch {
  return (input, init) => fetch(aim(input, aimed), init)
}

/** A reader with the app's guarded clients and this computer's clock, each request to a domain of `aimed` sent to its origin. */
export function testReader(aimed: Readonly<Record<string, string>> = {}): Reader {
  return { clientOf: remoteClientOf(aimedFetch(aimed)), now: () => Date.now() }
}
