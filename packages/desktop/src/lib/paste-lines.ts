import { present } from '@aleph/shared'
// A paste, as the rows it becomes (TASKS.md, found 2026-09-29).
//
// A heading can't start with a space in Org, so the file drops a row's
// leading spaces at the next load: a line that starts a row loses them now,
// and reads as it will then (the Enter split's rule, `useBlockEditor`). A
// blank line is no row: it used to become an empty one that stayed.

/** The editor's caret anchor, which an empty row holds. */
const ZERO_WIDTH = /[\u200b\ufeff]/gu

/** Whether `before`, the text ahead of the caret, leaves the caret at the row's start. */
export function startsRow(before: string): boolean {
  return before.replace(ZERO_WIDTH, '').trim() === ''
}

/**
 * The lines `text` pastes as: the first goes where the caret is, each one
 * after it is a row of its own. `atRowStart` says the caret starts its row,
 * so the first line loses its leading spaces too, and a blank first line
 * gives way to the next one.
 */
export function pasteLines(text: string, atRowStart: boolean): string[] {
  const [first = '', ...rest] = text.replace(/\r\n?/gu, '\n').split('\n')
  const rows = rest.filter(line => line.trim() !== '').map(line => line.replace(/^\s+/u, ''))
  let head = atRowStart ? first.replace(/^\s+/u, '') : first
  if (atRowStart && head === '' && rows.length > 0) head = present(rows.shift())
  return [head, ...rows]
}
