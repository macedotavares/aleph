// Quick capture (W2, docs/plans/tabs-and-windows.md): the draft the capture
// window holds lands here, on Enter or the Add button, as one row at the end
// of today's day node (docs/plans/capture-draft.md). Until then nothing of it
// is in the index: the window keeps it, and saves it with the app.

import { generateKeyBetween, isBlankDraft, type BlockWithPlacement, type CaptureDraft } from '@aleph/shared'
import type { Ctx } from './context.js'
import { addTag, createBlock, getOrCreateToday, setBlockNote, setTaskState, updateBlock } from './blocks.js'
import { getChildren } from './placements.js'
import { applyChildTags } from './tag-children.js'

/**
 * The draft as a row at the end of today, today made if needed, in one
 * transaction: its text through `updateBlock` (links, labels and the
 * Library's filing, as typing does), its tags through `addTag` (a template,
 * fields, a task setting), its note and its checkbox. A blank draft lands
 * nothing: null.
 */
export function fileCapture(ctx: Ctx, draft: CaptureDraft): BlockWithPlacement | null {
  if (isBlankDraft(draft)) return null
  return ctx.db.transaction(() => {
    const { dayId } = getOrCreateToday(ctx)
    const last = ctx.db
      .prepare('SELECT position FROM placements WHERE parent_id = ? ORDER BY position DESC LIMIT 1')
      .pluck()
      .get(dayId) as string | undefined
    const made = createBlock(ctx, '', null, dayId, generateKeyBetween(last ?? null, null))
    const id = made.block.id
    if (draft.content.trim() !== '') updateBlock(ctx, id, draft.content, null)
    for (const tag of draft.tags) addTag(ctx, id, tag)
    // Captured under the day: the day's child tags, as a row made there takes them.
    applyChildTags(ctx, dayId, id)
    if (draft.note.trim() !== '') setBlockNote(ctx, id, draft.note)
    if (draft.task !== null) setTaskState(ctx, id, draft.task)
    return getChildren(ctx, dayId).find((c) => c.block.id === id) ?? made
  })()
}
