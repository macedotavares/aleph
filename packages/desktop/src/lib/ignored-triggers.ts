// A trigger the user dismissed (Miguel's ask of 2026-10-10): once a `@` has
// opened the mention menu, Escape closed it, but every key after reopened it,
// since the `@` still started a word before the caret, and nothing could
// make a typed "@home" stay text. Escape, or the menu's Ignore row, marks
// that `@` (or `#`) in that block as ignored, and the editor opens no menu
// on it again: for good, across the row's remounts, keyed by where the
// trigger sits in the row's visible text.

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
export function isTriggerIgnored(blockId: string, kind: TriggerQuery['kind'], index: number): boolean {
  return ignored.get(blockId)?.has(key(kind, index)) ?? false
}
