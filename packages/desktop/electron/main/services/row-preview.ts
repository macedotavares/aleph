// A row's link card taken off, and put back (your answer of 2026-11-17,
// the backlog's 01a1e97a-4): its drawer's `:LINK_PREVIEW: off`, kept with
// the row in the file and on your devices, as a list's view is. The card's
// × takes it off; the row's menu's Show preview puts it back, and the window
// reads the page again (`forgetLinkPreview`, `link-preview.ts`).

import { nowMs, type Ctx } from './context.js'

/** Shows or hides the card under `blockId`'s link; its drawer gains or loses the line, so it is edited. */
export function setRowPreview(ctx: Ctx, blockId: string, shown: boolean): void {
  ctx.db.prepare('UPDATE blocks SET preview_off = ?, updated_at = ? WHERE id = ? AND preview_off IS NOT ?').run(shown ? null : 1, nowMs(), blockId, shown ? null : 1)
  ctx.requestOrgSync()
}
