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
import { quoteIdent } from '../db/sql.js'
import type { Ctx, VersionsPort } from '../services/context.js'
import { sharedVersionAt } from './shared-history.js'
import type { WorkspaceHistory } from './workspace-history.js'

/** How many versions stay open: Older and Newer step back and forth. */
const KEEP = 3

interface Open {
  ctx: Ctx
  /** The version's own text, ghosts left out: what Restore reads. Null for a shared node's, whose Restore reads its document. */
  text: string | null
}

/** A copy in memory of the index `live`, its blocks reading as `texts` has them. */
function copyOf(live: Db, texts: ReadonlyMap<string, string>): Db {
  const image = live.serialize()
  // A copy in memory has no write-ahead log, which bytes 18 and 19 of the header would ask for.
  image[18] = 1
  image[19] = 1
  const db = new Database(image)
  // The functions the reads call belong to a connection.
  runMigrations(db)
  // The copy is read and never written, but for these texts: a trigger has nothing to keep, and some call functions of the live connection alone.
  const triggers = db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'").pluck().all() as string[]
  for (const name of triggers) db.exec(`DROP TRIGGER ${quoteIdent(name)}`)
  const write = db.prepare('UPDATE blocks SET content = ? WHERE id = ? AND content IS NOT ?')
  db.transaction(() => {
    for (const [id, text] of texts) write.run(text, id, text)
  })()
  return db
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
    if (!this.open.has(scope)) this.keep(scope, { ctx: this.scratch(view.text), text })
    return { scope, marks: view.marks, exists }
  }

  /**
   * A shared node's page as it was at one of its document's versions: a copy
   * of the live index, so that all around the page stays as it is, with the
   * node's rows reading as they did then. The copy takes 20 ms at 20,000
   * rows, where an ordinary version reads the whole workspace anew.
   */
  openShared(live: Ctx, version: string, blockId: string): OpenedVersion {
    const scope = `${version}:${blockId}`
    const { texts, rows } = sharedVersionAt(live, version, blockId)
    if (!this.open.has(scope)) this.keep(scope, { ctx: this.over(copyOf(live.db, texts)), text: null })
    return { scope, marks: { added: [], changed: [...rows], removed: [] }, exists: texts.has(blockId) }
  }

  private keep(scope: string, open: Open): void {
    this.open.set(scope, open)
    while (this.open.size > KEEP) this.drop(present(this.open.keys().next().value))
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
    if (open?.text == null) throw new Error(`That version is no longer open: ${scope}`)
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
    return this.over(db)
  }

  /** The context reads of a version's index run in: nothing it holds is written or synced. */
  private over(db: Db): Ctx {
    return { db, requestOrgSync: () => {}, workspace: this.workspace, pastVersion: true }
  }
}
