// A built row's look in its content cell (backlog #31,
// docs/plans/built-text.md D11), on a row and on a page's title. Its editor
// holds the typed text, so a keystroke edits what you typed and the formula
// builds the row from it once the writes pause (rule §10: a decoration on
// the row's one editor). Where the typed text stands in the built text says
// how the rest of the built text is drawn:
// - once (`around`): the parts before and after it are drawn beside the
//   editor, outside it, so the caret, a selection, a paste and every key
//   work on the typed text alone; a press on a part puts the caret at the
//   typed text's nearer end. The parts read as the row's text at rest and in
//   muted ink while the caret is in the row, so nothing moves as it arrives.
// - nowhere (`none`): the built text stands in the editor's place, which
//   stays in the cell, out of sight and focusable, so the arrows still reach
//   the row; its text is read only, and a press opens the row's fields.
// - twice or more (`alone`): the built text at rest, the typed text alone
//   while the caret is in it.
// A build that failed leaves the row its text, and the error's token after
// it, faint, its words on hover.

import { useEffect, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject } from 'react'
import type { Block, BuiltText } from '@aleph/shared'
import { setCursorAt, setCursorAtEnd } from '../../lib/editor-dom.js'
import { builtErrorOf } from '../../lib/built-row.js'
import { isModKey } from '../../lib/keys.js'
import { ringRowBell } from '../../lib/row-bell.js'
import { useTagColorsContext } from '../../contexts/TagColorsContext.js'
import { StoredText } from '../StoredText.js'

interface RowBuiltInput {
  block: Pick<Block, 'content' | 'built'>
  /** The caret is in the row's editor. */
  editing: boolean
  readOnly: boolean
  divRef: RefObject<HTMLDivElement | null>
  /** The rest's classes: a row's by default, a page title's where it stands for the title. */
  className?: string
  /** A page title's count of its tasks done ("2/5"), drawn after the last of its text. A row's cell gives its own (`--task-count`). */
  taskCount?: string | undefined
  /** What the cell draws after the editor while it is edited: a sentence's formula popups. */
  after?: ReactNode
  /** A press on a row whose text is read only: its fields, opened. A page shows its fields under its title already. */
  onOpenFields?: (() => void) | undefined
}

export interface RowBuilt {
  /** Drawn before the editor: the built text's part before the typed text. */
  before: ReactNode
  /** Drawn after the editor: the part after the typed text, or the built text at rest, then an error's token. */
  cell: ReactNode
  /** The built text stands in the editor's place, the editor kept in the cell, out of sight. */
  rest: boolean
  /** The cell's classes for its form; null for a row no tag builds. */
  cellClass: string | null
}

export function useRowBuilt({ block, editing, readOnly, divRef, className = 'built-rest', taskCount, after = null, onOpenFields }: RowBuiltInput): RowBuilt {
  const built = block.built
  const { byId } = useTagColorsContext()
  useTextLocked(divRef, built?.place === 'none' && !readOnly)
  if (built === undefined) return { before: null, cell: after, rest: false, cellClass: null }
  const error = built.error === null ? null : <BuiltErrorToken built={built} tag={built.tag === null ? null : (byId.get(built.tag) ?? null)} />
  // Where a task's count follows the last of the text (`.built-end`).
  const end = <span className="built-end" data-task-count={taskCount} aria-hidden />
  if (built.place === 'around') {
    return {
      before: <BuiltPart side="before" text={built.before} divRef={divRef} readOnly={readOnly} />,
      cell: (
        <>
          <BuiltPart side="after" text={built.after} divRef={divRef} readOnly={readOnly} />
          {error}
          {end}
          {editing ? after : null}
        </>
      ),
      rest: false,
      cellClass: 'is-built',
    }
  }
  if (built.place === 'alone' && editing) {
    return {
      before: null,
      cell: (
        <>
          {error}
          {end}
          {after}
        </>
      ),
      rest: false,
      cellClass: 'is-built',
    }
  }
  const onMouseDown = (e: ReactMouseEvent<HTMLSpanElement>) => {
    const el = pressFocuses(e, divRef, readOnly)
    if (el === null) return
    setCursorAtEnd(el)
    if (built.place === 'none') onOpenFields?.()
  }
  return {
    before: null,
    cell: (
      <>
        <StoredText content={block.content} className={className} data-built-rest="" data-built-place={built.place} onMouseDown={onMouseDown} />
        {error}
        {end}
      </>
    ),
    rest: true,
    cellClass: 'is-built is-built-rest',
  }
}

/**
 * A plain press on built text drawn outside the editor gives the editor the
 * focus, and the caller places the caret. A press the marquee took (a
 * modified click selects the row) stays its own, and so does a read-only
 * row's.
 */
function pressFocuses(e: ReactMouseEvent<HTMLSpanElement>, divRef: RefObject<HTMLDivElement | null>, readOnly: boolean): HTMLDivElement | null {
  const el = divRef.current
  if (readOnly || el === null || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return null
  e.preventDefault()
  el.focus({ preventScroll: true })
  return el
}

/** A part of the built text beside the editor: a press puts the caret at the typed text's nearer end. */
function BuiltPart({ side, text, divRef, readOnly }: { side: 'before' | 'after'; text: string; divRef: RefObject<HTMLDivElement | null>; readOnly: boolean }) {
  if (text === '') return null
  const onMouseDown = (e: ReactMouseEvent<HTMLSpanElement>) => {
    const el = pressFocuses(e, divRef, readOnly)
    if (el === null) return
    if (side === 'before') setCursorAt(el, 0)
    else setCursorAtEnd(el)
  }
  return (
    <span className="built-part" data-built-part={side} onMouseDown={onMouseDown}>
      {text}
    </span>
  )
}

/** The token of the error a row's last build gave, faint after its text, its words on hover. */
function BuiltErrorToken({ built, tag }: { built: BuiltText; tag: string | null }) {
  if (built.error === null) return null
  const error = builtErrorOf(built.error, tag ?? 'the tag')
  return (
    <span className="built-error" data-built-error="" title={error.words}>
      {error.code}
    </span>
  )
}

/**
 * A row whose text is read only (`none`): its editor, kept focusable so the
 * arrows reach the row, takes no text and draws no caret. Enter still makes a row below it, from
 * the typed text's end, and the keys that move or delete the row work as on
 * any row; a key that would change the text rings the row's bell.
 */
function useTextLocked(divRef: RefObject<HTMLDivElement | null>, on: boolean): void {
  useEffect(() => {
    const el = divRef.current
    if (!on || el === null) return
    const refuse = (e: Event) => {
      e.preventDefault()
      e.stopPropagation()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !isModKey(e)) {
        setCursorAtEnd(el)
        return
      }
      const types = (e.key.length === 1 || e.key === 'Dead') && !isModKey(e)
      const deletes = (e.key === 'Backspace' || e.key === 'Delete') && !(isModKey(e) && e.shiftKey)
      if (types || deletes || (e.key === 'Enter' && e.shiftKey)) {
        refuse(e)
        ringRowBell(el)
      }
    }
    el.addEventListener('keydown', onKeyDown)
    for (const type of ['beforeinput', 'paste', 'cut', 'drop'] as const) el.addEventListener(type, refuse)
    // No caret: the hidden editor's would stand inside the built text, where no key types.
    el.dataset['drawnCaret'] = 'none'
    return () => {
      delete el.dataset['drawnCaret']
      el.removeEventListener('keydown', onKeyDown)
      for (const type of ['beforeinput', 'paste', 'cut', 'drop'] as const) el.removeEventListener(type, refuse)
    }
  }, [divRef, on])
}
