// The formulas in a row's sentence, in its editor (FX5, docs/plans/fx5-formulas-in-a-sentence.md
// 2.15, 2.20 and 2.25). Each chip is painted with its value from the window's
// store (`lib/formula-values.ts`), its row's facts until the store has one:
// after each draw of the row, each time the store's values change, and each
// time the editor is written again without a draw (an undo, a merge). Every
// key is held once, so a change set naming it reads it again. Opening a chip
// under the caret is step 9's.

import { useContext, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import type { KeptFormula } from '@aleph/shared'
import { DataVersionContext } from '../contexts/DataVersion.js'
import { formulaValueOf, holdFormulaValue, subscribeFormulaValues } from '../lib/formula-values.js'
import { chipKey, FORMULA_CHIP_CLASS, paintChip } from '../lib/inline-formula-dom.js'

type Subscribe = (topic: string, callback: () => void) => () => void

interface InlineFormulasInput {
  divRef: RefObject<HTMLDivElement | null>
  blockId: string
  /** The row's text as the index keeps it: a draw that changes it paints again. */
  content: string
  /** The values the row's list brought (`RowFacts.inline`). */
  facts: Readonly<Record<string, KeptFormula>> | undefined
  /** The row's text takes formulas (2.7): a plain row, a task, a quote, a plain value, never a formula row, code or a tag's name. */
  on: boolean
}

/** What a paint reads, kept current across draws. */
interface PaintWith {
  blockId: string
  facts: Readonly<Record<string, KeptFormula>> | undefined
  subscribe: Subscribe
  /** The keys held, and the `subscribe` they were held through. */
  held: { through: Subscribe | null; keys: Set<string> }
}

export function useInlineFormulas({ divRef, blockId, content, facts, on }: InlineFormulasInput): void {
  const { subscribe } = useContext(DataVersionContext)
  const paintWith = useRef<PaintWith>({ blockId, facts, subscribe, held: { through: null, keys: new Set() } })
  paintWith.current = { ...paintWith.current, blockId, facts, subscribe }
  const holds = on && content.includes('{=')
  // After each draw of the row: its chips as its text and its facts say.
  useLayoutEffect(() => {
    if (holds && divRef.current !== null) paintChips(divRef.current, paintWith.current)
  })
  // Between draws: a value heard, or the editor written again with no draw.
  useEffect(() => {
    const el = divRef.current
    if (!holds || el === null) return
    const repaint = () => {
      paintChips(el, paintWith.current)
    }
    const off = subscribeFormulaValues(repaint)
    const watch = new MutationObserver(repaint)
    watch.observe(el, { childList: true, subtree: true })
    return () => {
      off()
      watch.disconnect()
    }
  }, [divRef, holds])
}

/** Paint every chip in `el` from the store, or its fact; a key not held yet is held, and heard from then on. */
function paintChips(el: HTMLElement, { blockId, facts, subscribe, held }: PaintWith): void {
  if (held.through !== subscribe) {
    held.through = subscribe
    held.keys.clear()
  }
  for (const chip of el.querySelectorAll<HTMLElement>(`.${FORMULA_CHIP_CLASS}`)) {
    const key = chipKey(blockId, chip)
    if (key === null) continue
    const fact = facts?.[key]
    if (!held.keys.has(key)) {
      held.keys.add(key)
      holdFormulaValue(key, fact, subscribe)
    }
    paintChip(chip, key, formulaValueOf(key) ?? fact)
  }
}
