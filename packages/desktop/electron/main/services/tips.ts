// The tips put back from Settings (#72, docs/plans/tips-again.md): the
// first workspace's tips as Org text, for the window to paste through its
// history, so the paste is one step ⌘Z takes back.

import { tipsOrg } from '../first-run.js'
import type { Ctx } from './context.js'
import { getOrCreateToday } from './calendar-dates.js'

/**
 * The tips under one row named `title`, their link to today at the workspace's own day, made if it isn't there yet.
 * `network`: the window that asks shows Network, so the tips name the keys it shows.
 */
export function tipsText(ctx: Ctx, title: string, network: boolean): string {
  const { dayId } = getOrCreateToday(ctx)
  return tipsOrg(title, dayId, undefined, undefined, network)
}
