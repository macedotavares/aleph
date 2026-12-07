// The versions a node's history has open for reading (H2,
// docs/plans/history.md): each a scratch index of the file as it was, with
// the rows that version removed put back as ghosts under the page it was
// opened for (`versionPage`), so every row draws through the outline's one
// row. Reads that carry the version's scope answer from it (`ipc/index.ts`);
// writes are refused there. A few stay open, the newest kept.

import Database from 'better-sqlite3'
import type { Database as Db } from 'better-sqlite3'
import { versionPage } from '@aleph/org'
import { isCommitId, type OpenedVersion, present } from '@aleph/shared'
import { runMigrations, seedIfNeeded } from '../db/index.js'
import type { Ctx, VersionsPort } from '../services/context.js'
import type { WorkspaceHistory } from './workspace-history.js'

/** How many versions stay open: Older and Newer step back and forth. */
const KEEP = 3

interface Open {
  ctx: Ctx
  /** The version's own text, ghosts left out: what Restore reads. */
  text: string
}

export class VersionIndexes implements VersionsPort {
  private readonly open = new Map<string, Open>()

  constructor(
    private readonly history: WorkspaceHistory,
    private readonly load: (db: Db, text: string) => void,
    private readonly workspace: string,
  ) {}

  /** Open `blockId`'s page as it was at `commit`. */
  async openVersion(commit: string, blockId: string): Promise<OpenedVersion> {
    // A commit reaches git as an argument: only a full id gets there (S5).
    if (!isCommitId(commit)) throw new Error('A past version is named by its full commit id')
    const scope = `${commit}:${blockId}`
    const text = await this.history.textAt(commit)
    const parent = await this.history.parentOf(commit)
    const previous = parent === null ? null : await this.history.textAt(parent)
    const view = versionPage(text, previous, blockId)
    const exists = text.includes(`:ID: ${blockId}`)
    if (!this.open.has(scope)) {
      this.open.set(scope, { ctx: this.scratch(view.text), text })
      while (this.open.size > KEEP) {
        const oldest = present(this.open.keys().next().value)
        this.drop(oldest)
      }
    }
    return { scope, marks: view.marks, exists }
  }

  /** The context reads in `scope` answer from. */
  ctx(scope: string): Ctx {
    const open = this.open.get(scope)
    if (open === undefined) throw new Error(`That version is no longer open: ${scope}`)
    return open.ctx
  }

  /** The version in `scope`, loaded again without its ghosts: what Restore copies from. */
  cleanDb(scope: string): Db {
    const open = this.open.get(scope)
    if (open === undefined) throw new Error(`That version is no longer open: ${scope}`)
    return this.scratch(open.text).db
  }

  closeAll(): void {
    for (const scope of [...this.open.keys()]) this.drop(scope)
  }

  private drop(scope: string): void {
    const open = this.open.get(scope)
    this.open.delete(scope)
    try {
      open?.ctx.db.close()
    } catch {
      // why: a version's index lives in memory and is only read; a close that fails loses nothing, and the scope is forgotten either way.
    }
  }

  /** A scratch index of `text`, in memory, read the way a launch reads the file. */
  private scratch(text: string): Ctx {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    // As `openDatabase` sets it: a replaced row's delete reaches the triggers.
    db.pragma('recursive_triggers = ON')
    runMigrations(db)
    seedIfNeeded(db)
    this.load(db, text)
    return { db, requestOrgSync: () => {}, workspace: this.workspace, pastVersion: true }
  }
}
