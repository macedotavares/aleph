// The walk's cases for History's Restore (`scenarios.ts` takes them into its gaps, after audit W6): a page restored
// from a version, its undo and its redo (audit W2), and the same through a property to a value that lives there
// (backlog #96, docs/plans/restore-through-properties.md). Every test that walks the writer's workspace holds them.

import Database from 'better-sqlite3'
import { createBlock, setBlockNote, updateBlock } from '../electron/main/services/block-edits.js'
import { addPropertyValue } from '../electron/main/services/block-properties.js'
import { createPropertyDefinition } from '../electron/main/services/property-definitions.js'
import type { Ctx } from '../electron/main/services/context.js'
import { runMigrations, seedIfNeeded } from '../electron/main/db/index.js'
import { applyRestoreReceipt, restoreVersion } from '../electron/main/history/restore.js'
import { loadWorkspace } from '../electron/main/org-sync/load.js'
import { serializeWorkspace } from '../electron/main/org-sync/sync.js'
import { fieldRowId } from '../electron/main/services/tag-fields.js'
import { deleteRendering } from '../electron/main/services/delete-rendering.js'
import { DETAIL, FILM, PROJECT, STEP, placementOf, type Check } from './writer-workspace.js'

/** `run` given the version: the workspace as the files hold it now, read into an index of its own. */
function withVersion(ctx: Ctx, run: (version: Database.Database) => void): void {
  const version = new Database(':memory:')
  try {
    version.pragma('foreign_keys = ON')
    runMigrations(version)
    seedIfNeeded(version)
    loadWorkspace(version, serializeWorkspace(ctx.db))
    run(version)
  } finally {
    version.close()
  }
}

export const RESTORE_SCENARIOS: ReadonlyArray<readonly [name: string, run: (ctx: Ctx, check: Check) => void]> = [
  [
    'after a page restored from a version, the restore undone and done again (audit W2)',
    (ctx, check) => {
      withVersion(ctx, (version) => {
        updateBlock(ctx, STEP, 'A step, rewritten', null)
        createBlock(ctx, 'Added since', null, PROJECT, 'zz')
        deleteRendering(ctx, placementOf(ctx.db, DETAIL, STEP))
        setBlockNote(ctx, PROJECT, 'A note written since.')
        check('the page changed since the version')
        const receipt = restoreVersion(ctx, version, PROJECT)
        check('restored: text back, the removed row back, the row added since kept')
        applyRestoreReceipt(ctx, receipt, 'before')
        check('the restore undone')
        applyRestoreReceipt(ctx, receipt, 'after')
        check('the restore done again')
      })
    },
  ],
  // The film's director is a value written as its line, so the restore makes it anew with the film (step 5).
  [
    'after a page whose property holds a value with a row under it restored from a version, undone and done again (backlog #96)',
    (ctx, check) => {
      const summary = createPropertyDefinition(ctx, 'summary', 'free', true).id
      const value = addPropertyValue(ctx, { id: fieldRowId(FILM, summary), blockId: FILM, propertyId: summary }, 'A slow first act', null).refBlockId
      if (value === null) throw new Error('the value was made with no node')
      const row = createBlock(ctx, 'the kitchen scene', null, value, 'a0').block.id
      check('a value typed in a property, with a row under it')
      withVersion(ctx, (version) => {
        updateBlock(ctx, value, 'A slow first act, cut', null)
        deleteRendering(ctx, placementOf(ctx.db, row, value))
        updateBlock(ctx, FILM, 'In the Mood for Love, again', null)
        check('the value, its row and the film changed since')
        const receipt = restoreVersion(ctx, version, FILM)
        check('restored: the value’s text and its row back')
        applyRestoreReceipt(ctx, receipt, 'before')
        check('the restore undone')
        applyRestoreReceipt(ctx, receipt, 'after')
        check('the restore done again')
      })
    },
  ],
]
