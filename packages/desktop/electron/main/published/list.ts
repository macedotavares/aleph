// Settings' list of published nodes, a page at a time
// (docs/plans/n4-publish.md, 4.12): each node the cache holds, with its state
// against the instance or how it left the notes.

import type { Database } from 'better-sqlite3'
import { timeOf } from '@aleph/identity'
import type { LeftState, PublishAccount, PublishedEntry, PublishedList, RootState } from '@aleph/shared'
import { addressOf } from './dialog.js'
import { readRoots, type Root } from './store.js'

/** What the list asks of the keeper and the accounts. */
export interface Listing {
  stateOf: (root: string) => RootState | LeftState | null
  accountOn: (domain: string) => PublishAccount | null
}

function entryOf(row: Root, of: Listing): PublishedEntry {
  const account = of.accountOn(row.domain)
  return {
    root: row.root,
    title: row.title,
    domain: row.domain,
    address: account?.author === row.author ? addressOf(row.domain, account.handle, row.root) : null,
    state: of.stateOf(row.root) ?? row.state,
    publishedAt: timeOf(row.publishedAt ?? undefined),
  }
}

/** The `limit` nodes from `offset`, with how many the whole list has. */
export function publishedList(db: Database, of: Listing, offset: number, limit: number): PublishedList {
  const rows = readRoots(db)
  return { entries: rows.slice(offset, offset + limit).map((row) => entryOf(row, of)), total: rows.length }
}
