// A row's formula gestures (FX2, docs/plans/fx2-formula-rows.md 2.5): `=`
// typed alone on an empty plain row makes it a formula, and Backspace on its
// `=` alone a plain row again. Each lands at the key from the row its list
// brought (`formulaEdit`, `unformulaEdit`), and goes the main process's way
// when the rule can't make it. A formula's text is shown at the workspace's
// marks and kept in its stored form.

import { formulaEdit, FORMULA_KIND, unformulaEdit, type BlockWithPlacement, type KeyEdit, type Placement } from '@aleph/shared'
import { setEditorContent } from '../lib/editor-dom.js'
import { keptFormula } from '../lib/formula-text.js'
import { formulaFromPrefix, unmakeFormula } from '../services/formula-row.js'
import { editAtKey } from '../services/outline-edit.js'

interface FormulaRowInput {
  item: Omit<BlockWithPlacement, 'placement'> & { placement: Placement | null }
  /** The row's list is the window's (`atKeyRow`) and no live read stands in for its block: a gesture may land at the key. */
  atKey: boolean
  /** A plain row with no box, in the tree, that typing `=` may make a formula. */
  canBecome: boolean
  divRef: React.RefObject<HTMLDivElement | null>
  /** Draws the row again once a main-process write has landed. */
  bump: () => void
}

export function useFormulaRow({ item, atKey, canBecome, divRef, bump }: FormulaRowInput) {
  const isFormula = (item.block.kind ?? null) === FORMULA_KIND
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
            'make-formula',
            (row) => formulaEdit(row, Date.now()),
            () => formulaFromPrefix(item.block.id),
          )
        }
      : undefined,
    formula: isFormula
      ? {
          kept: keptFormula,
          onUnmake: () => {
            if (divRef.current) setEditorContent(divRef.current, '')
            gesture(
              'make-plain-line',
              (row) => unformulaEdit(row, Date.now()),
              () => unmakeFormula(item.block.id),
            )
          },
        }
      : undefined,
  }
}
