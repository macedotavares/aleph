import { useCallback, type MutableRefObject, type RefObject } from 'react'
import type { BlockRole } from '@aleph/shared'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { caretAtTextEdge, caretLine, verticalGoalX } from '../lib/caret-lines.js'
import { getCursorOffset, stepOverCodeMark, toggleEmphasis, toggleInlineCode } from '../lib/editor-dom.js'
import { holdEnterTyping } from '../lib/enter-hold.js'
import { emphasisShortcut, isModKey } from '../lib/keys.js'
import { ringRowBell } from '../lib/row-bell.js'
import type { useTitleEditor } from './useTitleEditor.js'
import type { useTitleTagMenu } from './useTitleTagMenu.js'

type TitleKey = React.KeyboardEvent<HTMLDivElement>

interface FormatKeyArgs {
  ref: RefObject<HTMLDivElement>
  /** A change of format as a step of its own (`useTitleEditor`). */
  formatStep: ReturnType<typeof useTitleEditor>['formatStep']
}

// The title's format keys: emphasis, Cmd+E, and Backspace or Delete beside
// a code span. True when the key was taken.
function formatKey(e: TitleKey, { ref, formatStep }: FormatKeyArgs): boolean {
  // Emphasis, as on the row (E1), a step of its own. A tag's name is a
  // word, never styled.
  const emphasis = emphasisShortcut(e)
  if (emphasis !== null) {
    e.preventDefault()
    const el = ref.current
    if (el) formatStep(el, (target) => toggleEmphasis(target, emphasis))
    return true
  }
  // Cmd+E: inline code, as on the row (C2), a step of its own. A tag's
  // name is a word, never code.
  if (isModKey(e) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'e') {
    e.preventDefault()
    const el = ref.current
    if (el) formatStep(el, toggleInlineCode)
    return true
  }
  // Beside a code span's hidden mark, Backspace and Delete step across it
  // first (C2).
  if ((e.key === 'Backspace' || e.key === 'Delete') && !isModKey(e) && !e.altKey && ref.current) {
    stepOverCodeMark(ref.current, e.key)
  }
  return false
}

interface EnterKeyArgs {
  ref: RefObject<HTMLDivElement>
  taskCmdEnterRef: MutableRefObject<() => void>
  openNote: () => void
  addFirstChild: () => Promise<string>
  /** The rows under the title are plain content: no search's results, no tag's Fields and Template, no definition's Options. */
  plainChildren: boolean
  /** The title is a tag's: Enter at its end rings. */
  tagTitle: boolean
}

// The title's Enters: Cmd+Enter, Alt+Enter and Enter. True when the key was
// taken.
function enterKey(e: TitleKey, { ref, taskCmdEnterRef, openNote, addFirstChild, plainChildren, tagTitle }: EnterKeyArgs): boolean {
  // Cmd+Enter → the checkbox, as on the row (O8).
  if (e.key === 'Enter' && isModKey(e)) {
    e.preventDefault()
    taskCmdEnterRef.current()
    return true
  }
  // Alt+Enter → the note under the title (O6).
  if (e.key === 'Enter' && e.altKey) {
    e.preventDefault()
    openNote()
    return true
  }
  // Titles are single-line; Enter never inserts a line break. From the
  // end of the title it adds a row at the top of the outline under it and
  // takes the caret there, as the note's Enter does. Not where the rows
  // under the title aren't plain content: a search node's are its results,
  // a tag's are its Fields and Template, a definition's its Options.
  if (e.key === 'Enter') {
    e.preventDefault()
    const el = ref.current
    const atEnd = el !== null && window.getSelection()?.isCollapsed === true && getCursorOffset(el) === el.textContent.length
    if (el !== null && atEnd && plainChildren) {
      // The new row takes the caret a few frames after the key; what is
      // typed meanwhile waits and goes there, as a row's Enter does (U3a).
      const hold = holdEnterTyping(el)
      addFirstChild().then(
        (id) => {
          hold.landIn(id)
        },
        () => {
          hold.release()
        },
      )
    } else if (el !== null && atEnd && tagTitle) {
      // A tag holds its configuration alone: a row goes into Fields or
      // Template, and Enter here rings (docs/plans/tag-page-config-only.md).
      ringRowBell(el)
    }
    return true
  }
  return false
}

// The title's arrows. The title is the row above the first one: ArrowUp /
// ArrowDown move between rows as they do in a row's editor
// (`useBlockEditor`): a visual line at a time, leaving from the first or
// last, x kept; Opt by paragraph. Shift only selects text: the title is not
// a row to select. True when the key was taken.
function arrowKey(e: TitleKey, el: HTMLDivElement | null, ctx: ReturnType<typeof useOutlinerContext>): boolean {
  if (!((e.key === 'ArrowUp' || e.key === 'ArrowDown') && el && !e.metaKey && !e.ctrlKey && !e.shiftKey)) return false
  const up = e.key === 'ArrowUp'
  if (e.altKey) return paragraphKey(e, el, up, ctx)
  const line = caretLine(el)
  if (line && !(up ? line.first : line.last)) return false
  if ((up ? ctx.peekPrev() : ctx.peekNext()) === null) return false
  e.preventDefault()
  const landing = { x: verticalGoalX(line?.x ?? el.getBoundingClientRect().left) }
  if (up) ctx.focusPrev(landing)
  else ctx.focusNext(landing)
  return true
}

// Opt with an arrow: by paragraph, leaving from the title's first or last
// character. True when the key was taken.
function paragraphKey(e: TitleKey, el: HTMLDivElement, up: boolean, ctx: ReturnType<typeof useOutlinerContext>): boolean {
  if (!window.getSelection()?.isCollapsed || !caretAtTextEdge(el, up ? 'start' : 'end')) return false
  e.preventDefault()
  if (up) ctx.focusPrev('start')
  else ctx.focusNext('end')
  return true
}

interface TitleKeysArgs extends FormatKeyArgs, Omit<EnterKeyArgs, 'plainChildren' | 'tagTitle'> {
  /** The title is a tag's name. */
  isTagTitle: boolean
  isTagBlock: boolean
  blockKind: string | null | undefined
  role: BlockRole['role']
  /** The `#` menu's keys (`useTitleTagMenu`), ahead of the title's own. */
  menuKey: ReturnType<typeof useTitleTagMenu>['menuKey']
  applyTagAndAdd: (tag: string) => Promise<void>
  createTagFromQuery: () => void
}

/**
 * The hoisted title's keys (docs/plans/split-outliner.md, seam 4): the `#`
 * menu's first, then the format keys, the Enters, the arrows and Escape, each
 * taking the key or passing it on.
 */
export function useTitleKeys(args: TitleKeysArgs) {
  const { ref, isTagTitle, formatStep, taskCmdEnterRef, openNote, addFirstChild } = args
  const { isTagBlock, blockKind, role, menuKey, applyTagAndAdd, createTagFromQuery } = args
  const ctx = useOutlinerContext()
  return useCallback(
    (e: TitleKey) => {
      if (menuKey(e, applyTagAndAdd, createTagFromQuery)) return
      if (formatKey(e, { ref, formatStep })) return
      const plainChildren = blockKind !== 'search' && !isTagTitle && !isTagBlock && role !== 'property-definition'
      if (enterKey(e, { ref, taskCmdEnterRef, openNote, addFirstChild, plainChildren, tagTitle: isTagTitle || isTagBlock })) return
      if (arrowKey(e, ref.current, ctx)) return
      // Escape ends the edit, as in a row, so in writing mode the next one leaves the mode.
      if (e.key === 'Escape') {
        e.preventDefault()
        ref.current?.blur()
      }
      // Cmd+Z / Cmd+Shift+Z are owned by the global handler in App.tsx —
      // contentEditable native undo is suppressed there via preventDefault in
      // the capture phase.
    },
    [menuKey, createTagFromQuery, applyTagAndAdd, ctx, openNote, addFirstChild, blockKind, isTagTitle, isTagBlock, role, formatStep, ref, taskCmdEnterRef],
  )
}
