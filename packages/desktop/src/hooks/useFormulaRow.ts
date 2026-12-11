// A row's formula gestures (FX2, docs/plans/fx2-formula-rows.md 2.5): `=`
// typed alone on an empty plain row makes it a formula, and Backspace on its
// `=` alone a plain row again. Each lands at the key from the row its list
// brought (`formulaEdit`, `unformulaEdit`), and goes the main process's way
// when the rule can't make it. A formula's text is shown at the workspace's
// marks and kept in its stored form.
//
// A formula right under a property's definition is the property's own (FX4,
// docs/plans/fx4-formulas-in-fields.md 2.5): Set by · Formula made it, and
// it stays a formula whatever its text. Backspace on its `=` alone rings
// and changes nothing, and its row emptied takes its `=` back when the
// caret leaves (`useRowPointer.tsx`; backlog #1555).

import { useEffect, useRef } from 'react'
import {
  formulaEdit,
  formulaOptionsOfNumbers,
  formulaShownText,
  formulaStoredText,
  FORMULA_KIND,
  unformulaEdit,
  type BlockWithPlacement,
  type KeyEdit,
  type Placement,
} from '@aleph/shared'
import { getCursorOffset, serializeEditorDOM, setCursorAt, setEditorContent } from '../lib/editor-dom.js'
import { useWorkspaceSetting } from '../lib/workspace-settings.js'
import { keptFormula } from '../lib/formula-text.js'
import { formulaFromPrefix, MAKE_FORMULA, MAKE_PLAIN_TEXT, unmakeFormula } from '../services/formula-row.js'
import { editAtKey } from '../services/outline-edit.js'

interface FormulaRowInput {
  item: Omit<BlockWithPlacement, 'placement'> & { placement: Placement | null }
  /** The row's list is the window's (`atKeyRow`) and no live read stands in for its block: a gesture may land at the key. */
  atKey: boolean
  /** A plain row with no box, in the tree, that typing `=` may make a formula. */
  canBecome: boolean
  /** The row sits right under a property's definition: a formula there keeps its kind. */
  keepsKind: boolean
  /** The bell, for a gesture that changes nothing. */
  ring: () => void
  divRef: React.RefObject<HTMLDivElement | null>
  /** Draws the row again once a main-process write has landed. */
  bump: () => void
}

export function useFormulaRow({ item, atKey, canBecome, keepsKind, ring, divRef, bump }: FormulaRowInput) {
  const isFormula = (item.block.kind ?? null) === FORMULA_KIND
  useShownAtTheMarks(isFormula, divRef)
  const placement = item.placement
  const gesture = (label: string, rule: (row: BlockWithPlacement) => KeyEdit | null, mainWay: () => Promise<void>) => {
    const made = atKey && placement !== null ? rule({ ...item, placement }) : null
    if (made !== null && editAtKey({ label, ...made, primaryBlockId: item.block.id })) return
    void mainWay().then(bump)
  }
  return {
    isFormula,
    onFormulaPrefix: canBecome
      ? () => {
          gesture(
            MAKE_FORMULA,
            (row) => formulaEdit(row, Date.now()),
            () => formulaFromPrefix(item.block.id),
          )
        }
      : undefined,
    formula: isFormula
      ? {
          kept: keptFormula,
          onUnmake: () => {
            if (keepsKind) {
              ring()
              return
            }
            if (divRef.current) setEditorContent(divRef.current, '')
            gesture(
              MAKE_PLAIN_TEXT,
              (row) => unformulaEdit(row, Date.now()),
              () => unmakeFormula(item.block.id),
            )
          },
        }
      : undefined,
  }
}

/**
 * A formula's editor (its row's, its hoisted title's) follows a change of the
 * workspace's marks (Settings › Numbers): its text, read in the marks it was
 * shown in, is shown again in the new ones, its caret kept at its offset. The
 * index keeps one form, so nothing is written.
 */
export function useShownAtTheMarks(isFormula: boolean, divRef: React.RefObject<HTMLDivElement | null>): void {
  const numbers = useWorkspaceSetting('numbers')
  const shownIn = useRef(numbers)
  useEffect(() => {
    const before = shownIn.current
    shownIn.current = numbers
    const el = divRef.current
    if (!isFormula || el === null || before === numbers) return
    const dom = serializeEditorDOM(el)
    const next = formulaShownText(formulaStoredText(dom, formulaOptionsOfNumbers(before)), formulaOptionsOfNumbers(numbers))
    if (next === dom) return
    const focused = document.activeElement === el
    const offset = focused ? getCursorOffset(el) : 0
    setEditorContent(el, next)
    if (focused) setCursorAt(el, Math.min(offset, el.textContent.length))
  }, [isFormula, numbers, divRef])
}
