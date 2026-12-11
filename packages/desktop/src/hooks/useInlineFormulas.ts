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
// `}` typed at the end of an open body, and, while the editor has the focus,
// each change of the selection; a chip open as the editor loses the focus
// closes.
//
// While a chip is open (2.16, 2.24): the picker, the signature and pointing on
// its body (`assistOpenFormula`), on a handle the row's popups read, its keys
// asked before the chip's own; its live result and its links' values
// (`liveFormula`). The row draws once, as its first chip opens, to put the
// popups in; a row whose text holds a formula has them from its first draw.

import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import type { KeptFormula } from '@aleph/shared'
import { DataVersionContext } from '../contexts/DataVersion.js'
import { formulaValueOf, holdFormulaValue, subscribeFormulaValues } from '../lib/formula-values.js'
import { chipKey, FORMULA_CHIP_CLASS, paintChip } from '../lib/inline-formula-dom.js'
import { closeChip, closeTypedBrace, followSelection, formulaKeyDown, openChipAtPress, openChipIn, wrapTypedFormula } from '../lib/inline-formula-edit.js'
import { liveFormula } from '../lib/inline-formula-live.js'
import { assistOpenFormula, pickerKeyDown, useAssistHandle, type FormulaAssistHandle } from './useFormulaAssist.js'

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
  /** An open chip has the picker, the signature and pointing (2.24); a page's title has none (FX5 step 11). */
  assist?: boolean
}

/** What a paint reads, kept current across draws. */
interface PaintWith {
  blockId: string
  facts: Readonly<Record<string, KeptFormula>> | undefined
  subscribe: Subscribe
  /** The keys held, and the `subscribe` they were held through. */
  held: { through: Subscribe | null; keys: Set<string> }
}

export function useInlineFormulas({ divRef, blockId, content, facts, on, editable, assist = true }: InlineFormulasInput): {
  onInlineFormulaKeyDown: (e: KeyboardEvent) => boolean
  /** The popups' handle, while the row can hold an open formula: null otherwise. */
  inlineAssist: FormulaAssistHandle | null
} {
  const { subscribe } = useContext(DataVersionContext)
  const handle = useAssistHandle()
  // A chip has opened in this row: its popups are drawn from then on.
  const [opened, setOpened] = useState(false)
  const openedRef = useRef(false)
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
    const opening = () => {
      if (openedRef.current) return
      openedRef.current = true
      setOpened(true)
    }
    return underTheCaret(
      el,
      openChipWatch(el, () => paintWith.current.blockId, assist ? handle : null, opening),
    )
  }, [divRef, takes, handle, assist])
  const onInlineFormulaKeyDown = useCallback(
    (e: KeyboardEvent): boolean => {
      const el = divRef.current
      if (!takes || el === null || e.nativeEvent.isComposing) return false
      // The picker first: Enter, Tab, Esc and the arrows are its while it shows.
      if (pickerKeyDown(handle, e)) return true
      if (!formulaKeyDown(el, e)) return false
      e.preventDefault()
      return true
    },
    [divRef, takes, handle],
  )
  return { onInlineFormulaKeyDown, inlineAssist: assist && takes && (holds || opened) ? handle : null }
}

/** What follows the chip open in an editor: `sync` as it may have changed, `end` as the editor loses the focus. */
interface OpenChipWatch {
  sync: () => void
  end: () => void
}

/** The open chip's assist (with a `handle`) and live result, started as a chip opens and ended as it closes or goes; `opening` told at each open. */
function openChipWatch(el: HTMLElement, blockId: () => string, handle: FormulaAssistHandle | null, opening: () => void): OpenChipWatch {
  let open: { chip: HTMLElement; stop: () => void } | null = null
  const end = () => {
    open?.stop()
    open = null
  }
  const sync = () => {
    const chip = openChipIn(el)
    if (chip === open?.chip) return
    end()
    if (chip === null) return
    const stopAssist = handle === null ? () => {} : assistOpenFormula(chip, el, blockId(), handle)
    const stopLive = liveFormula(el, chip, blockId())
    open = {
      chip,
      stop: () => {
        stopAssist()
        stopLive()
      },
    }
    opening()
  }
  return { sync, end }
}

/** The editor's listeners for its chips under the caret; the function that takes them away. */
function underTheCaret(el: HTMLElement, watch: OpenChipWatch): () => void {
  const follow = () => {
    followSelection(el)
  }
  // A chip opens and closes by its attribute; an undo or a redraw can take it away whole.
  const opens = new MutationObserver(watch.sync)
  const onFocus = () => {
    document.addEventListener('selectionchange', follow)
    opens.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-formula-open'] })
  }
  const onBlur = () => {
    document.removeEventListener('selectionchange', follow)
    const open = openChipIn(el)
    if (open !== null) closeChip(open, null)
    opens.disconnect()
    watch.end()
  }
  const onPress = (e: MouseEvent) => {
    if (e.button === 0 && e.detail === 1 && !e.shiftKey && !e.metaKey && !e.altKey && !e.ctrlKey && openChipAtPress(el, e.target)) e.preventDefault()
  }
  const onBeforeInput = (e: InputEvent) => {
    if (e.inputType === 'insertText' && !e.isComposing && (wrapTypedFormula(el, e.data) || closeTypedBrace(el, e.data))) e.preventDefault()
  }
  if (document.activeElement === el) onFocus()
  el.addEventListener('focus', onFocus)
  el.addEventListener('blur', onBlur)
  el.addEventListener('mousedown', onPress)
  el.addEventListener('beforeinput', onBeforeInput)
  return () => {
    document.removeEventListener('selectionchange', follow)
    opens.disconnect()
    watch.end()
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
