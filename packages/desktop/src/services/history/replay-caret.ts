import { displayTagName } from '@aleph/shared'
import { getCursorOffset } from '../../lib/editor-dom.js'
import { contentToVisibleText } from '../../lib/render-links.js'
import type { Command } from './types.js'

// Where the caret stands around a step: its offset in a row as a step is
// recorded, and where it lands once an undo or a redo wrote a row's text,
// after the stretch that came back.

/** The text a replayed command wrote to a block, and what it replaced. */
export function replayedText(cmd: Command, dir: 'undo' | 'redo'): { blockId: string; from: string; to: string } | null {
  if (cmd.kind === 'updateBlock') {
    return dir === 'undo' ? { blockId: cmd.blockId, from: cmd.after, to: cmd.before } : { blockId: cmd.blockId, from: cmd.before, to: cmd.after }
  }
  if (cmd.kind === 'renameTag') {
    const [from, to] = dir === 'undo' ? [cmd.after, cmd.before] : [cmd.before, cmd.after]
    return { blockId: cmd.blockId, from: displayTagName(from), to: displayTagName(to) }
  }
  if (cmd.kind === 'sharedText') return cmd.shown === undefined ? null : { blockId: cmd.blockId, ...cmd.shown }
  if (cmd.kind === 'linkUnlinkedMention') {
    return dir === 'undo'
      ? { blockId: cmd.blockId, from: cmd.afterContent, to: cmd.beforeContent }
      : { blockId: cmd.blockId, from: cmd.beforeContent, to: cmd.afterContent }
  }
  return null
}

/** Where the changed stretch ends in `to`'s visible text: after what came back. */
export function changeEnd(from: string, to: string): number {
  const a = contentToVisibleText(from)
  const b = contentToVisibleText(to)
  let prefix = 0
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++
  let suffix = 0
  const room = Math.min(a.length, b.length) - prefix
  while (suffix < room && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++
  return b.length - suffix
}

/** The caret's offset in `blockId`'s editor, when the caret is there. */
export function caretIn(blockId: string | null): number | null {
  if (blockId === null || typeof document === 'undefined') return null
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || el.dataset.blockId !== blockId) return null
  return getCursorOffset(el)
}
