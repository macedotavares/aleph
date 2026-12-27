// Quick capture (W2, docs/plans/tabs-and-windows.md): the draft the capture
// window holds lands here, on Enter or the Add button, as one row at the end
// of today's day node (docs/plans/capture-draft.md). Until then nothing of it
// is in the index: the window keeps it, and saves it with the app.
//
// The phone's captures land here too (M2,
// docs/plans/m2-snapshot-and-captures.md), each under the day it was made,
// with its own id and time.

import type { Database } from 'better-sqlite3'
import {
  canonicalTagName,
  captureDay,
  generateKeyBetween,
  isBlankDraft,
  type BlockWithPlacement,
  type CaptureDraft,
} from '@aleph/shared'
import { AppError, type Ctx } from './context.js'
import { getOrCreateDate, getOrCreateToday } from './calendar-dates.js'
import { addTag } from './tag-edits.js'
import { createBlock, setBlockNote, updateBlock } from './block-edits.js'
import { getChildren } from './child-rows.js'
import { applyChildTags } from './tag-children.js'
import { setTaskState } from './task-state.js'

/** Where and when a capture made elsewhere lands: a phone's (`PhoneCapture`). */
export interface CaptureLanding {
  /** The day it was made, `2026-10-20`. */
  day: string
  /** The row's id, its `:ID:`. */
  id: string
  /** When it was made, in ms: the row's `:CREATED:`. */
  createdAt: number
}

/**
 * The draft as a row at the end of today, today made if needed, in one
 * transaction: its text through `updateBlock` (links, labels and the
 * Library's filing, as typing does), its tags through `addTag` (a template,
 * fields, a task setting), its note and its checkbox. A blank draft lands
 * nothing: null.
 *
 * With `at`, it lands at the end of the day `at` names, the day made in date
 * order if needed, and keeps its id and time. A capture whose id is a block
 * already, live or in the trash, was filed before, and lands nothing: null.
 */
export function fileCapture(ctx: Ctx, draft: CaptureDraft, at?: CaptureLanding): BlockWithPlacement | null {
  if (isBlankDraft(draft)) return null
  return ctx.db.transaction(() => {
    if (at !== undefined && isTaken(ctx.db, at.id)) return null
    const { dayId } = at === undefined ? getOrCreateToday(ctx) : getOrCreateDay(ctx, at.day)
    const last = ctx.db
      .prepare('SELECT position FROM placements WHERE parent_id = ? ORDER BY position DESC LIMIT 1')
      .pluck()
      .get(dayId) as string | undefined
    const made = createBlock(
      ctx,
      '',
      null,
      dayId,
      generateKeyBetween(last ?? null, null),
      at === undefined ? {} : { id: at.id, created: at.createdAt },
    )
    const id = made.block.id
    if (draft.content.trim() !== '') updateBlock(ctx, id, draft.content, null)
    // In Org form, as every path that names a tag gives it: a phone's come as typed.
    for (const tag of draft.tags) {
      const name = canonicalTagName(tag)
      if (name !== '') addTag(ctx, id, name)
    }
    // Captured under the day: the day's child tags, as a row made there takes them.
    applyChildTags(ctx, dayId, id)
    if (draft.note.trim() !== '') setBlockNote(ctx, id, draft.note)
    if (draft.task !== null) setTaskState(ctx, id, draft.task)
    // A capture from the phone says so (docs/plans/mcp-and-api.md, F6);
    // one from this Mac's capture window was typed here.
    if (at !== undefined) ctx.db.prepare("UPDATE blocks SET origin = 'phone' WHERE id = ?").run(id)
    return getChildren(ctx, dayId).find((c) => c.block.id === id) ?? made
  })()
}

/** Whether `id` is a block's, live or in the trash. */
function isTaken(db: Database, id: string): boolean {
  return db.prepare('SELECT 1 FROM blocks WHERE id = ? UNION ALL SELECT 1 FROM trash WHERE block_id = ?').get(id, id) !== undefined
}

/** The day a capture names, made in date order if needed. */
function getOrCreateDay(ctx: Ctx, day: string) {
  const date = captureDay(day)
  if (date === null) throw AppError.invalidInput(`not a day: ${day}`)
  return getOrCreateDate(ctx, date.y, date.m, date.d)
}
