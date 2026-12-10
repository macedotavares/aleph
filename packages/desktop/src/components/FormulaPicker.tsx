// The formula picker and the signature on screen (FX3,
// docs/plans/fx3-picking-and-pointing.md 2.5 and 2.6, design-system D150):
// both read the formula editor's store (`hooks/useFormulaAssist.ts`) and draw
// on the typing menus' one surface (`PortaledAutocomplete`), the picker's
// rows as the @ menu's (`PopupRow`, `SuggestionRow`), so no second popup
// primitive (rule §10). The row they belong to never draws again for them.
//
// Each popup reads its own part of the store's snapshot, so a key draws only
// the popup whose part it changed: typing `=SUM(ABOVE)` draws the signature
// at `(` and `)` alone, and the picker at the keys that open, narrow or close
// it. Nothing is drawn while both are shut. A row's text is a memoised
// `SuggestionRow`, so a key that narrows the list or moves the highlight
// draws the rows' buttons and leaves their text as it was.

import { Fragment, memo, useCallback, useMemo, useSyncExternalStore } from 'react'
import { formulaOptionsOfNumbers } from '@aleph/shared'
import { PopupRow, PortaledAutocomplete } from './AutocompletePopups.js'
import { SuggestionRow } from './SuggestionRow.js'
import { EmptyState } from './EmptyState.js'
import { useSelectedInView } from '../hooks/useSelectedInView.js'
import type { FormulaAssistHandle } from '../hooks/useFormulaAssist.js'
import type { FormulaAssistPicker } from '../lib/formula-assist.js'
import { getVisibleOffsetRect } from '../lib/editor-dom.js'
import { POPUP_GAP, type PlacedBox } from '../lib/floating.js'
import { NEAR_LABEL } from '../lib/near-rows.js'
import { pickerRowValue } from '../lib/formula-picker-values.js'
import { useWorkspaceSetting } from '../lib/workspace-settings.js'

type Row = FormulaAssistPicker['rows'][number]

/** A node found by what the word may have meant (S5). */
const isNear = (row: Row | undefined): boolean => row?.kind === 'node' && row.candidate.near === true

/** The picker under the word and the signature above the caret's line, for one formula editor. */
export const FormulaAssistPopups = memo(function FormulaAssistPopups({ assist }: { assist: FormulaAssistHandle }) {
  return (
    <>
      <FormulaSignature assist={assist} />
      <FormulaPicker assist={assist} />
    </>
  )
})

/** The signature (2.6): above the line, or below it near the top of the view, where the picker then opens under it. */
function FormulaSignature({ assist }: { assist: FormulaAssistHandle }) {
  const signature = useSyncExternalStore(assist.subscribe, assist.getSignature)
  const el = signature === null ? null : assist.editor()
  const anchor = signature?.anchor
  const onPlaced = useCallback(
    (box: PlacedBox) => {
      const line = el === null || anchor === undefined ? null : getVisibleOffsetRect(el, anchor)
      const below = line !== null && box.top >= line.bottom - 0.5
      assist.setPickerGap(below ? POPUP_GAP + box.height + POPUP_GAP : undefined)
    },
    [assist, el, anchor],
  )
  if (signature === null || el === null) return null
  return (
    <PortaledAutocomplete className="formula-signature" caretIn={el} anchorOffset={signature.anchor} placement="top-start" onPlaced={onPlaced}>
      <span role="tooltip" id={assist.ids.signature}>
        {signature.parts.map((part, i) => (
          <span key={i} className={part.arg === undefined ? undefined : `formula-signature-arg${part.current === true ? ' is-current' : ''}`}>
            {part.text}
          </span>
        ))}
      </span>
    </PortaledAutocomplete>
  )
}

/** The list (2.5): functions and words, then nodes, then the near rows; a group's label only when both groups have rows. */
function FormulaPicker({ assist }: { assist: FormulaAssistHandle }) {
  const picker = useSyncExternalStore(assist.subscribe, assist.getPicker)
  const gap = useSyncExternalStore(assist.subscribe, assist.getPickerGap)
  const numbers = useWorkspaceSetting('numbers')
  const options = useMemo(() => formulaOptionsOfNumbers(numbers), [numbers])
  const { itemRefs } = useSelectedInView(picker?.highlight ?? 0)
  const el = picker === null ? null : assist.editor()
  if (picker === null || el === null || (picker.rows.length === 0 && !picker.answered)) return null
  const both = picker.words > 0 && picker.rows.length > picker.words
  return (
    <PortaledAutocomplete className="mention-autocomplete formula-picker" caretIn={el} anchorOffset={picker.anchor} gap={gap}>
      <div role="listbox" id={assist.ids.listbox} aria-label="Formula suggestions">
        {picker.at && picker.rows.length === 0 && (
          <EmptyState size="list" className="mention-autocomplete-empty">
            No nodes fit here.
          </EmptyState>
        )}
        {picker.rows.map((row, i) => {
          const nearStart = isNear(row) && !isNear(picker.rows[i - 1])
          const value = pickerRowValue(row, picker.previews.get(row.key), options)
          return (
            <Fragment key={row.key}>
              {both && i === 0 && (
                <div className="global-search-group-label formula-picker-label" role="presentation">
                  Functions
                </div>
              )}
              {both && i === picker.words && (
                <div className="global-search-group-label formula-picker-label" role="presentation">
                  Nodes
                </div>
              )}
              {nearStart && (
                <div className="global-search-group-label mention-near-label" role="presentation">
                  {NEAR_LABEL}
                </div>
              )}
              <PopupRow
                selected={i === picker.highlight}
                rowRef={(r) => {
                  itemRefs.current[i] = r
                }}
                optionId={assist.ids.option(row.key)}
                onPick={() => {
                  assist.assist()?.pick(i)
                }}
                onHover={() => {
                  assist.assist()?.hover(i)
                }}
              >
                {row.kind === 'node' ? (
                  <SuggestionRow
                    title={row.candidate.as === 'sum' ? `SUM(${row.candidate.label})` : row.candidate.label}
                    tags={row.candidate.tags}
                    ancestors={row.candidate.ancestors}
                    value={value.text}
                    valueName={value.name}
                  />
                ) : (
                  <SuggestionRow title={row.name} aside={row.kind === 'function' ? row.signature : undefined} detail={row.description} value={value.text} />
                )}
              </PopupRow>
            </Fragment>
          )
        })}
      </div>
    </PortaledAutocomplete>
  )
}
