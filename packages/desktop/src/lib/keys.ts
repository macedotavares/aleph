import type { Emphasis } from '@aleph/shared'
// The platform's command modifier: Cmd on the Mac, Ctrl elsewhere.
//
// Aleph's shortcuts used to take either key, so on the Mac every Ctrl chord
// fired one too, and Ctrl is where the Mac keeps its Emacs-style text keys:
// Ctrl+F moves the caret forward a character, Ctrl+Y pastes back what Ctrl+K
// cut. On the Mac those now reach the text.

import { IS_MAC } from './platform.js'

export { IS_MAC }

/**
 * The press types a character: one character, with no Cmd or Ctrl. Option
 * counts as typing on the Mac, where it makes characters: a Portuguese
 * layout types `@`, `[` and `{` with it. Every place that starts a row or a
 * value from a typed key asks this, so `@` on an empty day's + row opens the
 * mention list on that layout too (TASKS.md, CRITICAL, 2026-10-11).
 */
export function typesCharacter(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean }): boolean {
  return e.key.length === 1 && !e.metaKey && !e.ctrlKey && (IS_MAC || !e.altKey)
}

/** A picker's arrows, which go round: the row after `index`, or before it, of `count`. From -1, none highlighted, ↓ takes the first and ↑ the last. */
export function stepAround(index: number, down: boolean, count: number): number {
  if (count === 0) return 0
  if (down) return (index + 1) % count
  return index <= 0 ? count - 1 : index - 1
}

/**
 * ArrowDown and ArrowUp step a list's selection down and up, from -1 (its Create
 * row) to the last of `count` results; the key is taken. False for any other key.
 */
export function stepSelection(
  e: { key: string; preventDefault: () => void },
  setSelectedIndex: (step: (index: number) => number) => void,
  count: number,
): boolean {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return false
  e.preventDefault()
  setSelectedIndex((i) => (e.key === 'ArrowDown' ? Math.min(i + 1, count - 1) : Math.max(i - 1, -1)))
  return true
}

/** The shortcut modifier is held: Cmd on the Mac, Ctrl elsewhere. */
export function isModKey(e: { metaKey: boolean; ctrlKey: boolean }): boolean {
  return IS_MAC ? e.metaKey : e.ctrlKey
}

/**
 * The emphasis a key makes in text (E1, docs/plans/inline-emphasis.md):
 * Cmd+B bold, Cmd+I italic, Cmd+U underline, Cmd+Shift+X strikethrough,
 * Cmd+Shift+H highlight (docs/plans/selection-toolbar.md).
 */
export function emphasisShortcut(e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; key: string }): Emphasis | null {
  if (!isModKey(e) || e.altKey) return null
  const key = e.key.toLowerCase()
  if (e.shiftKey) return key === 'x' ? 'strike' : key === 'h' ? 'highlight' : null
  return key === 'b' ? 'bold' : key === 'i' ? 'italic' : key === 'u' ? 'underline' : null
}

/** A Ctrl+click on the Mac, which is a right-click there. */
export function isMacContextClick(e: { ctrlKey: boolean }): boolean {
  return IS_MAC && e.ctrlKey
}
