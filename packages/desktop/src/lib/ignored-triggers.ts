// A trigger the user dismissed (Miguel's ask of 2026-10-10): once a `@` has
// opened the mention menu, Escape closed it, but every key after reopened it,
// since the `@` still started a word before the caret, and nothing could
// make a typed "@home" stay text. Escape, or the menu's Ignore row, marks
// that `@` (or `#`) in that block as ignored, and the editor opens no menu
// on it again: for good, across the row's remounts, keyed by where the
// trigger sits in the row's visible text.

import { noTagHere } from './shared-lock.js'
import type { TriggerQuery } from './trigger-query.js'

const ignored = new Map<string, Set<string>>()

const key = (kind: TriggerQuery['kind'], index: number) => `${kind}:${index}`

/** Open no menu on this trigger of `blockId` again. */
export function ignoreTrigger(blockId: string, kind: TriggerQuery['kind'], index: number): void {
  let set = ignored.get(blockId)
  if (set === undefined) {
    set = new Set()
    ignored.set(blockId, set)
  }
  set.add(key(kind, index))
}

/** Whether the user dismissed this trigger of `blockId`. */
function isTriggerIgnored(blockId: string, kind: TriggerQuery['kind'], index: number): boolean {
  return ignored.get(blockId)?.has(key(kind, index)) ?? false
}

/**
 * The trigger a row opens its menu on: none the user dismissed, no `@` where
 * mentions are off, and no `#` where the row takes no tag, which `refuseTag`
 * says why. Each stays a character like any other.
 */
export function offeredTrigger(
  found: TriggerQuery | null,
  row: { blockId: string; mentions: boolean; refuseTag?: (() => void) | undefined },
): TriggerQuery | null {
  if (found === null || isTriggerIgnored(row.blockId, found.kind, found.index)) return null
  if (found.kind === 'mention' && !row.mentions) return null
  return found.kind === 'tag' && row.refuseTag ? noTagHere(found.query, row.refuseTag) : found
}
