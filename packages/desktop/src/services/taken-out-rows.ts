// A row that left a shared node took ids of its own in the main process (docs/plans/moved-out-row.md, section 6.8).
// The window landed the move at the key under the old ids, since only the main process knows which rows leave: closed
// rows, rows in the Trash, lines to nodes that live elsewhere. When the answer comes, the window shows the rows under
// their new ids as the same rows. Each list takes the new placements in the old ones' slots, with no fade, and the
// caret goes to the new row at the offset it had. Letters typed in the old row before the new one mounted come with
// it, as typing the new row saves. For 3 s a save that still names an old id goes to the new one. An undo's take-back
// does the same the other way.

import type { TakenOut } from '@aleph/shared'
import { bridgeBump } from './data-version-bridge.js'
import { heldRows } from './held-rows.js'
import { cssEscape } from './history/dom-writes.js'
import { getCursorOffsetWithin, serializeEditorDOM, setEditorContent } from '../lib/editor-dom.js'

/** Raised on the window with `{ from, to, col }` when the row the caret is in takes another id: the outline that shows it puts the caret in the new row (`OutlinerContext`). */
export const ROW_RENAMED_EVENT = 'aleph:row-renamed'

/** A row the caret was in, under its old id and its new one, and where the caret stood in it. */
export interface RowRenamed {
  from: string
  to: string
  col: number | null
}

/** How long a save that names an old id goes to the new one, and how long the new row's editor is waited for, in milliseconds: a split's carry time. */
const CARRY_MS = 3000

type Pair = readonly [from: string, to: string]

/** The old ids a take-out renamed, each with its new id and when the pair lapses. */
const carried = new Map<string, { to: string; until: number }>()

/** The id a write that names `blockId` goes to: the new id of a row a take-out renamed in the last 3 s, or `blockId`. */
export function resolveRow(blockId: string): string {
  const kept = carried.get(blockId)
  if (kept === undefined) return blockId
  if (kept.until > Date.now()) return kept.to
  carried.delete(blockId)
  return blockId
}

/** The main process answered a write that took rows out of a shared node: the window shows them under their new ids. */
export function takenOutLanded(t: TakenOut): void {
  const until = Date.now() + CARRY_MS
  for (const [from, to] of t.blocks) carried.set(from, { to, until })
  renamed(t.blocks, t.places)
}

/** An undo took the rows back: the window shows them under their old ids again. */
export function takenBackLanded(t: TakenOut): void {
  for (const [from] of t.blocks) carried.delete(from)
  const back = (pairs: readonly Pair[]): Pair[] => pairs.map(([from, to]) => [to, from] as const)
  renamed(back(t.blocks), back(t.places))
}

/** The rows `blocks` name, in the slots of the places `places` name, land as the same rows, and the caret follows. */
function renamed(blocks: readonly Pair[], places: readonly Pair[]): void {
  for (const [from, to] of blocks) heldRows.swapped(from, to)
  const next = new Map(blocks)
  // Once the lists are notified, before React mounts the new rows, the old row's editor still shows what was typed in it.
  bridgeBump(
    undefined,
    () => {
      followCaret(next)
    },
    { swapped: [...places], still: blocks.map(([, to]) => to) },
  )
}

/** The editor the caret is in, when it is a row's text: a pill widget draws its text from its block, and no caret stands in it. */
function focusedText(): HTMLElement | null {
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || el.dataset['blockId'] === undefined || el.dataset['pillWidget'] !== undefined) return null
  return el
}

/** The caret in a renamed row goes to its new row, at the offset it had, with the text its editor shows. */
function followCaret(next: ReadonlyMap<string, string>): void {
  const el = focusedText()
  const from = el?.dataset['blockId']
  const to = from === undefined ? undefined : next.get(from)
  if (el === null || from === undefined || to === undefined) return
  const detail: RowRenamed = { from, to, col: getCursorOffsetWithin(el) ?? null }
  window.dispatchEvent(new CustomEvent<RowRenamed>(ROW_RENAMED_EVENT, { detail }))
  carryText(to, serializeEditorDOM(el))
}

/**
 * The new row's editor shows `typed` as it mounts, when the text it mounts with differs: letters typed in the old row
 * after the gesture went into the shared node's copy of a row that left it, and reach no index. An input event tells
 * the editor, which saves the text and records it as typing in the new row. The check runs as the editor enters the
 * page, in the commit's own turn, before the caret reaches it, so no key lands in between.
 */
function carryText(to: string, typed: string): void {
  const found = (): HTMLElement | null => document.querySelector<HTMLElement>(`[data-block-id="${cssEscape(to)}"]:not([data-pill-widget])`)
  const show = (el: HTMLElement): void => {
    if (serializeEditorDOM(el) === typed) return
    setEditorContent(el, typed)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const now = found()
  if (now !== null) {
    show(now)
    return
  }
  const observer = new MutationObserver(() => {
    const el = found()
    if (el === null) return
    stop()
    show(el)
  })
  const timer = setTimeout(() => {
    stop()
  }, CARRY_MS)
  const stop = (): void => {
    observer.disconnect()
    clearTimeout(timer)
  }
  observer.observe(document.body, { childList: true, subtree: true })
}
