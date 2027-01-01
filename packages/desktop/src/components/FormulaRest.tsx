import type { MouseEvent as ReactMouseEvent } from 'react'
import { formulaOptionsOfNumbers, formulaRowShown, type FormulaValue, type KeptFormula } from '@aleph/shared'
import { sharerOf } from '../lib/unshared-words.js'
import { useWorkspaceSetting } from '../lib/workspace-settings.js'

// A formula row's two looks inside its content cell (FX2,
// docs/plans/fx2-formula-rows.md 2.6, design-system D144), decorations of the
// one row primitive (rule §10): at rest, its name and its value in place of
// the formula; while the caret is in it, the faint result after the row's own
// editable. Every state changes at once (motion rules 1, 2 and 6). A formula
// whose value is a list shows it in words in both (FX6, D26), and its items
// under the row (`FormulaListRows`).

/** What a pending value says to a screen reader. */
const PENDING_NAME = 'Calculating…'
/** No value yet: what a pending formula's name is read beside. */
const NOTHING: FormulaValue = { kind: 'empty' }

/** The faint `=` between a name and its value at rest (user's word, 2026-12-16): drawn by the row, in no stored text, and silent to a screen reader. */
const SIGN = (
  <span className="formula-sign" aria-hidden="true">
    =
  </span>
)

/** The workspace's marks, for a formula's results as its row and the list under it show them. */
export function useFormulaOptions() {
  return formulaOptionsOfNumbers(useWorkspaceSetting('numbers'))
}

/** A formula row's name as plain text; null when it has none. */
export function formulaNameOf(content: string, options: ReturnType<typeof useFormulaOptions>): string | null {
  return formulaRowShown(content, NOTHING, options).name
}

/** The row at rest as plain text, for a name cut to one line: `Total = 8.15`, or the value alone; an error's token; `…` while pending. */
export function formulaRestText(content: string, kept: KeptFormula | undefined, options: ReturnType<typeof useFormulaOptions>): string {
  const pending = kept === undefined || 'pending' in kept
  const { name, shown } = formulaRowShown(content, pending ? NOTHING : kept.value, options)
  const value = pending ? '…' : (shown.error?.code ?? shown.text)
  if (name === null) return value
  return `${name} ${shown.error === undefined ? '= ' : ''}${value}`
}

/**
 * The row at rest: its name, then its value, or the value alone; an error's
 * token and its words; `…` while pending. A press puts the caret at the end
 * of the formula (`onPress`), where a pill's rest wants a double click.
 */
export function FormulaRest({ content, kept, onPress }: { content: string; kept: KeptFormula | undefined; onPress?: (() => void) | undefined }) {
  const options = useFormulaOptions()
  const onMouseDown = (e: ReactMouseEvent<HTMLSpanElement>) => {
    // A press the marquee took (a modified click selects the row) stays its own.
    if (onPress === undefined || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    onPress()
  }
  if (kept === undefined || 'pending' in kept) {
    const name = formulaNameOf(content, options)
    return (
      <span className="formula-rest" data-formula-state="pending" onMouseDown={onMouseDown}>
        {name !== null && <span className="formula-name">{name}</span>}
        {name !== null && SIGN}
        <span className="formula-value" role="img" aria-label={PENDING_NAME}>
          …
        </span>
      </span>
    )
  }
  const { name, shown } = formulaRowShown(content, kept.value, options, sharerOf(kept.value))
  return (
    <span className="formula-rest" data-formula-state={shown.error === undefined ? 'value' : 'error'} onMouseDown={onMouseDown}>
      {name !== null && <span className="formula-name">{name}</span>}
      {name !== null && shown.error === undefined && SIGN}
      {shown.error === undefined ? (
        <span className="formula-value">{shown.text}</span>
      ) : (
        <>
          <span className="formula-error">{shown.error.code}</span>
          <span className="formula-error-words">{shown.error.words}</span>
        </>
      )}
    </span>
  )
}

/**
 * The faint result after the formula while the caret is in it: `→ 11 580`.
 * A text that doesn't parse yet shows `→ …` until the caret leaves, as does a
 * value still pending: an error flashing at each key of a half-typed formula
 * tells nothing.
 */
export function FormulaResult({ content, kept }: { content: string; kept: KeptFormula | undefined }) {
  const options = useFormulaOptions()
  let text = '…'
  if (kept !== undefined && !('pending' in kept) && !(kept.value.kind === 'error' && kept.value.why === 'parse')) {
    text = formulaRowShown(content, kept.value, options).shown.text
  }
  return (
    <span className="formula-result" contentEditable={false}>
      {`→ ${text}`}
    </span>
  )
}
