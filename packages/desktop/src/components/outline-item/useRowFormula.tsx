// A formula row's look in its content cell (FX2, docs/plans/fx2-formula-rows.md
// 2.6): at rest its name and value (`FormulaRest`) stand where the text would,
// the editable kept in the cell, out of sight and focusable, so a click, an
// arrow or a focus asked for lands in the one editor (rule §10); while the
// caret is in it, the formula with its faint result after it, and each link's
// value faint after the link; and while editing, the formula picker and the
// signature (FX3), which read the editor's store and never draw the row again.
// Any other row draws the popups of a formula in its sentence (FX5).

import { useEffect, type RefObject } from 'react'
import type { BlockWithPlacement, Placement } from '@aleph/shared'
import { FormulaRest, FormulaResult } from '../FormulaRest.js'
import { FormulaAssistPopups } from '../FormulaPicker.js'
import type { FormulaAssistHandle } from '../../hooks/useFormulaAssist.js'
import { useFormulaValue } from '../../hooks/useFormulaValue.js'
import { linkValues } from '../../lib/formula-link-values.js'
import { setCursorAtEnd } from '../../lib/editor-dom.js'

interface RowFormulaInput {
  item: Omit<BlockWithPlacement, 'placement'> & { placement: Placement | null }
  isFormula: boolean
  /** The caret is in the row's editor. */
  editing: boolean
  readOnly: boolean
  /** The row's text as the index keeps it. */
  content: string
  divRef: RefObject<HTMLDivElement | null>
  /** The editor's picker and signature, null where the formula can't be edited; for a sentence, those of the formulas in it. */
  assist: FormulaAssistHandle | null
}

export function useRowFormula({ item, isFormula, editing, readOnly, content, divRef, assist }: RowFormulaInput) {
  const kept = useFormulaValue(isFormula ? item.block.id : null, item.facts?.formula)
  useLinkValues(divRef, isFormula && editing)
  // A row whose sentence holds a formula: the popups of the one open in it (FX5 2.24).
  if (!isFormula) return { cell: assist !== null ? <FormulaAssistPopups assist={assist} /> : null, rest: false }
  // A property's formula works out a value for each node, and has none of
  // its own (`per-node`): it shows its text at rest, and no result while
  // edited (FX4, docs/plans/fx4-formulas-in-fields.md 2.15).
  if (kept !== undefined && !('pending' in kept) && kept.value.kind === 'error' && kept.value.why === 'per-node') {
    return { cell: editing && assist !== null ? <FormulaAssistPopups assist={assist} /> : null, rest: false }
  }
  const rest = !editing
  const enter = () => {
    const el = divRef.current
    if (el === null) return
    el.focus({ preventScroll: true })
    setCursorAtEnd(el)
  }
  return {
    cell: rest ? (
      <FormulaRest content={content} kept={kept} onPress={readOnly ? undefined : enter} />
    ) : (
      <>
        <FormulaResult content={content} kept={kept} />
        {assist !== null && <FormulaAssistPopups assist={assist} />}
      </>
    ),
    rest,
  }
}

/** While the caret is in a formula, each link's value faint after it (`lib/formula-link-values.ts`): read as the caret arrives, and again as the typing pauses. */
function useLinkValues(divRef: RefObject<HTMLDivElement | null>, on: boolean): void {
  useEffect(() => {
    const el = divRef.current
    if (!on || el === null) return
    const links = linkValues(el)
    el.addEventListener('input', links.typed)
    return () => {
      el.removeEventListener('input', links.typed)
      links.stop()
    }
  }, [divRef, on])
}
