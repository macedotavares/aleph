// What publishing holds for the workspace open now (docs/plans/n4-publish.md,
// 4.3 and 4.6): its `published.db`, beside its index, and its keeper. Both
// belong to one index folder, so another workspace gets its own, and this one
// is retired: its keeper stopped, a call that runs told to stop, and the cache
// closed once nothing reads it.

import type { Database } from 'better-sqlite3'
import { dirname } from 'node:path'
import type { Ctx } from '../services/context.js'
import { Keeper, type KeeperOptions } from './keeper.js'
import { openPublishedDb } from './store.js'

/** The index's folder, which names the workspace a `Ctx` is of. */
export const folderOf = (ctx: Ctx): string => dirname(ctx.db.name)

export class PublishedWorkspace {
  readonly db: Database
  readonly keeper: Keeper
  /** Aborted as the workspace is retired. */
  readonly retired = new AbortController()

  constructor(
    readonly folder: string,
    getCtx: () => Ctx | null,
    options: Omit<KeeperOptions, 'db' | 'getCtx'>,
  ) {
    this.getCtx = () => {
      const ctx = getCtx()
      return this.retired.signal.aborted || ctx === null || folderOf(ctx) !== folder ? null : ctx
    }
    this.db = openPublishedDb(folder)
    this.keeper = new Keeper({ ...options, db: this.db, getCtx: this.getCtx })
  }

  /** This workspace while it is the open one, else null: a call never reads or writes another's. */
  readonly getCtx: () => Ctx | null

  /** Stops the keeper and closes the cache once the keeper and `running`, the calls under way, have ended. */
  async retire(running: Promise<unknown>): Promise<void> {
    this.retired.abort()
    this.keeper.stop()
    await Promise.allSettled([this.keeper.idle(), running])
    this.db.close()
  }
}
