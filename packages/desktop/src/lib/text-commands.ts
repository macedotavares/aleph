// The text actions with no keys of their own (docs/plans/selection-toolbar.md):
// Link to a node and Clear formatting, run on the selection in the editor
// being edited, from the selection toolbar or the palette. An editor that
// takes them listens for the event and says so with `data-formats`
// (`links` when it takes Link too). The actions with keys press them instead
// (`useCustomShortcuts`), so there is one way in for each.

import { ZWSP_RE } from '@aleph/shared'

export type TextCommand = 'link' | 'clear'

export const TEXT_COMMAND_EVENT = 'aleph:text-command'

export interface TextCommandDetail {
  command: TextCommand
}

/** The editor holding the keys, if it takes text commands. */
export function formattingEditor(): HTMLElement | null {
  const el = document.activeElement
  return el instanceof HTMLElement && el.hasAttribute('data-formats') ? el : null
}

/** Whether `el` takes Link: a row, where `@` on a selection makes one. */
export function takesLinks(el: HTMLElement): boolean {
  return el.getAttribute('data-formats') === 'links'
}

/** Whether `el` holds a selection of something more than spaces. */
export function hasTextSelection(el: HTMLElement): boolean {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return false
  const range = sel.getRangeAt(0)
  if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) return false
  // A pill's label is text the range holds, so a pill alone counts.
  return range.toString().replace(ZWSP_RE, '').trim() !== '' || range.cloneContents().querySelector('.inline-link, .file-chip') !== null
}

export function runTextCommand(el: HTMLElement, command: TextCommand): void {
  el.dispatchEvent(new CustomEvent<TextCommandDetail>(TEXT_COMMAND_EVENT, { detail: { command } }))
}
