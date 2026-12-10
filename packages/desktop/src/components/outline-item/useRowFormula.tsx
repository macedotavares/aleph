// A formula row's look in its content cell (FX2, docs/plans/fx2-formula-rows.md
// 2.6): at rest its name and value (`FormulaRest`) stand where the text would,
// the editable kept in the cell, out of sight and focusable, so a click, an
// arrow or a focus asked for lands in the one editor (rule §10); while the
// caret is in it, the formula with its faint result after it, and each link's
// value faint after the link; and while editing, the formula picker and the
// signature (FX3), which read the editor's store and never draw the row again.

import { useEffect, type RefObject } from 'react'
import { formulaOptionsOfNumbers, formulaShown, type BlockWithPlacement, type KeptFormula, type Placement } from '@aleph/shared'
import { FormulaRest, FormulaResult } from '../FormulaRest.js'
import { FormulaAssistPopups } from '../FormulaPicker.js'
import type { FormulaAssistHandle } from '../../hooks/useFormulaAssist.js'
import { useFormulaValue } from '../../hooks/useFormulaValue.js'
import { readFormulaValues } from '../../lib/formula-ipc.js'
import { setCursorAtEnd } from '../../lib/editor-dom.js'
import { workspaceSettings } from '../../lib/workspace-settings.js'

/** A link in the formula's editor, by the node it names. */
const LINK = '.inline-link[data-link-id]'
/** How long the typing pauses before the links' values are read again, as the text saves. */
const LINKS_PAUSE_MS = 300

interface RowFormulaInput {
  item: Omit<BlockWithPlacement, 'placement'> & { placement: Placement | null }
  isFormula: boolean
  /** The caret is in the row's editor. */
  editing: boolean
  readOnly: boolean
  /** The row's text as the index keeps it. */
  content: string
  divRef: RefObject<HTMLDivElement | null>
  /** The editor's picker and signature, null where the formula can't be edited. */
  assist: FormulaAssistHandle | null
}

export function useRowFormula({ item, isFormula, editing, readOnly, content, divRef, assist }: RowFormulaInput) {
  const kept = useFormulaValue(isFormula ? item.block.id : null, item.facts?.formula)
  useLinkValues(divRef, isFormula && editing)
  if (!isFormula) return { cell: null, rest: false }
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

/** A link's value as it shows faint after the link: a value, an error's token, `…` while pending. */
function linkValueText(kept: KeptFormula | undefined): string | null {
  if (kept === undefined) return null
  if ('pending' in kept) return '…'
  return formulaShown(kept.value, formulaOptionsOfNumbers(workspaceSettings().numbers)).text
}

/**
 * While the caret is in a formula, each link's value faint after it, drawn by
 * CSS from `data-formula-value` (outliner.css), so nothing enters the text:
 * read as the caret arrives, and again as the typing pauses.
 */
function useLinkValues(divRef: RefObject<HTMLDivElement | null>, on: boolean): void {
  useEffect(() => {
    const el = divRef.current
    if (!on || el === null) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const links = () => [...el.querySelectorAll<HTMLElement>(LINK)]
    const ask = () => {
      const ids = [...new Set(links().map((link) => link.dataset['linkId'] ?? ''))].filter((id) => id !== '')
      if (ids.length === 0) return
      readFormulaValues(ids)
        .then((read) => {
          if (cancelled) return
          for (const link of links()) {
            const text = linkValueText(read[link.dataset['linkId'] ?? ''])
            if (text === null || text === '') link.removeAttribute('data-formula-value')
            else link.setAttribute('data-formula-value', text)
          }
        })
        .catch(() => {
          // why: the links show no value until the next pause reads them.
        })
    }
    const onInput = () => {
      clearTimeout(timer)
      timer = setTimeout(ask, LINKS_PAUSE_MS)
    }
    ask()
    el.addEventListener('input', onInput)
    return () => {
      cancelled = true
      clearTimeout(timer)
      el.removeEventListener('input', onInput)
      for (const link of links()) link.removeAttribute('data-formula-value')
    }
  }, [divRef, on])
}
