// A built row's look in its content cell (backlog #31,
// docs/plans/built-text.md D11, stage 4). Its editor holds the typed text, so
// a keystroke edits what you typed, and the formula builds the row from it
// once the writes pause. At rest the built text stands where the text would,
// the editor kept in the cell, out of sight and focusable, as a formula row's
// rest is (rule §10: one editor); a press on it puts the caret at the typed
// text's end. The parts drawn around the typed text while it is edited are
// stage 5's.

import type { MouseEvent as ReactMouseEvent, ReactNode, RefObject } from 'react'
import type { Block } from '@aleph/shared'
import { setCursorAtEnd } from '../../lib/editor-dom.js'
import { StoredText } from '../StoredText.js'

interface RowBuiltInput {
  block: Pick<Block, 'content' | 'built'>
  /** The caret is in the row's editor. */
  editing: boolean
  readOnly: boolean
  divRef: RefObject<HTMLDivElement | null>
  /** The rest's classes: a row's by default, a page title's where it stands for the title. */
  className?: string
  /** A page title's count of its tasks done ("2/5"), drawn after the text as the title draws it. A row's cell draws its own. */
  taskCount?: string | undefined
}

export function useRowBuilt({ block, editing, readOnly, divRef, className = 'built-rest', taskCount }: RowBuiltInput): { cell: ReactNode; rest: boolean } {
  if (block.built === undefined || editing) return { cell: null, rest: false }
  const onMouseDown = (e: ReactMouseEvent<HTMLSpanElement>) => {
    // A press the marquee took (a modified click selects the row) stays its own.
    const el = divRef.current
    if (readOnly || el === null || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    el.focus({ preventScroll: true })
    setCursorAtEnd(el)
  }
  return {
    cell: <StoredText content={block.content} className={className} data-built-rest="" data-task-count={taskCount} onMouseDown={onMouseDown} />,
    rest: true,
  }
}
