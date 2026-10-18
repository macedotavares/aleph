// The workspace's clippings tag (Settings › PDFs, TASKS.md 2026-10-18).
//
// One tag, or none, that every clipping made from a PDF after it is chosen
// takes; the clippings made before keep the tags they have (your answer,
// 2026-10-16). Kept in `tag_clippings` and written to the tag's drawer as
// `:CLIPPINGS: on` (`tag-marks.ts`). `clipPassage` adds it as it makes the
// clipping, in the same write, so the clipping's undo takes it back too. A
// tag that extends it doesn't stand in for it.

import type { ClippingsTag } from '@aleph/shared'
import type { Ctx } from './context.js'
import { getMarkedTag, setMarkedTag } from './tag-marks.js'

/** The clippings tag, or null. */
export function getClippingsTag(ctx: Ctx): ClippingsTag | null {
  return getMarkedTag(ctx, 'tag_clippings')
}

/** Choose the clippings tag, or none. Every other tag loses the key. */
export function setClippingsTag(ctx: Ctx, tagId: string | null): void {
  setMarkedTag(ctx, 'tag_clippings', tagId)
}
