// The formulas in a row's sentence, in its editor (FX5, docs/plans/fx5-formulas-in-a-sentence.md
// 2.15, 2.20 and 2.25). Each chip is painted with its value from the window's
// store (`lib/formula-values.ts`), its row's facts until the store has one:
// after each draw of the row, each time the store's values change, and each
// time the editor is written again without a draw (an undo, a merge). Every
// key is held once, so a change set naming it reads it again. An open chip is
// left as it is until it closes: a key typed in it asks for nothing.
//
// Under the caret (2.21, 2.22): the keys, asked before the row's
// (`onInlineFormulaKeyDown`), a press on a closed chip, `=` typed after `{`,
// and, while the editor has the focus, each change of the selection; a chip
// open as the editor loses the focus closes.

import { useCallback, useContext, useEffect, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from 'react'
import type { KeptFormula } from '@aleph/shared'
import { DataVersionContext } from '../contexts/DataVersion.js'
import { formulaValueOf, holdFormulaValue, subscribeFormulaValues } from '../lib/formula-values.js'
import { chipKey, FORMULA_CHIP_CLASS, paintChip } from '../lib/inline-formula-dom.js'
import { closeChip, followSelection, formulaKeyDown, openChipAtPress, openChipIn, wrapTypedFormula } from '../lib/inline-formula-edit.js'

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
  /** The row can be edited here: its chips open under the caret. */
  editable: boolean
}

/** What a paint reads, kept current across draws. */
interface PaintWith {
  blockId: string
  facts: Readonly<Record<string, KeptFormula>> | undefined
  subscribe: Subscribe
  /** The keys held, and the `subscribe` they were held through. */
  held: { through: Subscribe | null; keys: Set<string> }
}

export function useInlineFormulas({ divRef, blockId, content, facts, on, editable }: InlineFormulasInput): {
  onInlineFormulaKeyDown: (e: KeyboardEvent) => boolean
} {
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
    watch.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-formula-open'] })
    return () => {
      off()
      watch.disconnect()
    }
  }, [divRef, holds])
  const takes = on && editable
  useEffect(() => {
    const el = divRef.current
    if (!takes || el === null) return
    return underTheCaret(el)
  }, [divRef, takes])
  const onInlineFormulaKeyDown = useCallback(
    (e: KeyboardEvent): boolean => {
      const el = divRef.current
      if (!takes || el === null || e.nativeEvent.isComposing || !formulaKeyDown(el, e)) return false
      e.preventDefault()
      return true
    },
    [divRef, takes],
  )
  return { onInlineFormulaKeyDown }
}

/** The editor's listeners for its chips under the caret; the function that takes them away. */
function underTheCaret(el: HTMLElement): () => void {
  const follow = () => {
    followSelection(el)
  }
  const onFocus = () => {
    document.addEventListener('selectionchange', follow)
  }
  const onBlur = () => {
    document.removeEventListener('selectionchange', follow)
    const open = openChipIn(el)
    if (open !== null) closeChip(open, null)
  }
  const onPress = (e: MouseEvent) => {
    if (e.button === 0 && e.detail === 1 && !e.shiftKey && !e.metaKey && !e.altKey && !e.ctrlKey && openChipAtPress(el, e.target)) e.preventDefault()
  }
  const onBeforeInput = (e: InputEvent) => {
    if (e.inputType === 'insertText' && !e.isComposing && wrapTypedFormula(el, e.data)) e.preventDefault()
  }
  if (document.activeElement === el) onFocus()
  el.addEventListener('focus', onFocus)
  el.addEventListener('blur', onBlur)
  el.addEventListener('mousedown', onPress)
  el.addEventListener('beforeinput', onBeforeInput)
  return () => {
    document.removeEventListener('selectionchange', follow)
    el.removeEventListener('focus', onFocus)
    el.removeEventListener('blur', onBlur)
    el.removeEventListener('mousedown', onPress)
    el.removeEventListener('beforeinput', onBeforeInput)
  }
}

/** Paint every chip in `el` from the store, or its fact; a key not held yet is held, and heard from then on. */
function paintChips(el: HTMLElement, { blockId, facts, subscribe, held }: PaintWith): void {
  if (held.through !== subscribe) {
    held.through = subscribe
    held.keys.clear()
  }
  for (const chip of el.querySelectorAll<HTMLElement>(`.${FORMULA_CHIP_CLASS}:not(.is-open)`)) {
    const key = chipKey(blockId, chip)
    if (key === null) {
      paintChip(chip, null, undefined)
      continue
    }
    const fact = facts?.[key]
    if (!held.keys.has(key)) {
      held.keys.add(key)
      holdFormulaValue(key, fact, subscribe)
    }
    paintChip(chip, key, formulaValueOf(key) ?? fact)
  }
}
