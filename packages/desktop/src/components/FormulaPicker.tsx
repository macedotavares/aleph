// The formula picker and the signature on screen (FX3,
// docs/plans/fx3-picking-and-pointing.md 2.5 and 2.6, design-system D150):
// both read the formula editor's store (`hooks/useFormulaAssist.ts`) and draw
// on the typing menus' one surface (`PortaledAutocomplete`), the picker's
// rows as the @ menu's (`PopupRow`, `SuggestionRow`), so no second popup
// primitive (rule §10). The row they belong to never draws again for them.

import { Fragment, memo, useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { formulaOptionsOfNumbers, formulaShown, type FormulaOptions, type FormulaPreview, type KeptFormula } from '@aleph/shared'
import { PopupRow, PortaledAutocomplete } from './AutocompletePopups.js'
import { SuggestionRow } from './SuggestionRow.js'
import { EmptyState } from './EmptyState.js'
import { useSelectedInView } from '../hooks/useSelectedInView.js'
import type { FormulaAssistHandle } from '../hooks/useFormulaAssist.js'
import type { FormulaAssistPicker } from '../lib/formula-assist.js'
import { getVisibleOffsetRect } from '../lib/editor-dom.js'
import { POPUP_GAP, type PlacedBox } from '../lib/floating.js'
import { NEAR_LABEL } from '../lib/near-rows.js'
import { amount } from '../lib/status-words.js'
import { useWorkspaceSetting } from '../lib/workspace-settings.js'

type Row = FormulaAssistPicker['rows'][number]

/** A node found by what the word may have meant (S5). */
const isNear = (row: Row | undefined): boolean => row?.kind === 'node' && row.candidate.near === true

/** What a pending value says to a screen reader, as a formula's own does (FX2). */
const PENDING_NAME = 'Calculating…'

/** A value as the picker shows it: its text at the workspace's marks, `…` while pending. */
function valueText(kept: KeptFormula, options: FormulaOptions): string {
  return 'pending' in kept ? '…' : formulaShown(kept.value, options).text
}

/** A list's sum once worked out, for its row's value; none when it is too long to work out here. */
function sumText(preview: FormulaPreview | undefined, options: FormulaOptions): string | null {
  if (preview === undefined || 'tooLong' in preview) return null
  return valueText(preview, options)
}

/** What a row shows at its end (2.5's table), and what a screen reader says for it when pending. */
function rowValue(row: Row, preview: FormulaPreview | undefined, options: FormulaOptions): { text?: string; name?: string } {
  if (row.kind === 'function') return {}
  const sum = sumText(preview, options)
  if (row.kind === 'word') return sum === null ? {} : { text: sum }
  const c = row.candidate
  if (c.value !== undefined) return { text: valueText(c.value, options), ...('pending' in c.value ? { name: PENDING_NAME } : {}) }
  if (c.rows === undefined) return {}
  const count = amount(c.rows, 'nodes')
  return { text: sum === null ? count : `${count} · ${sum}` }
}

/** The picker under the word and the signature above the caret's line, for one formula editor. */
export function FormulaAssistPopups({ assist }: { assist: FormulaAssistHandle }) {
  const snapshot = useSyncExternalStore(assist.subscribe, assist.getSnapshot)
  const el = assist.editor()
  // Where the signature had to go below the line (near the top of the view),
  // the picker opens under it (2.6).
  const [pickerGap, setPickerGap] = useState<number | undefined>(undefined)
  const signatureAnchor = snapshot.signature?.anchor
  const onSignaturePlaced = useCallback(
    (box: PlacedBox) => {
      const line = el === null || signatureAnchor === undefined ? null : getVisibleOffsetRect(el, signatureAnchor)
      const below = line !== null && box.top >= line.bottom - 0.5
      const gap = below ? POPUP_GAP + box.height + POPUP_GAP : undefined
      setPickerGap((was) => (was === gap ? was : gap))
    },
    [el, signatureAnchor],
  )
  if (el === null) return null
  return (
    <>
      {snapshot.signature !== null && (
        <PortaledAutocomplete
          className="formula-signature"
          caretIn={el}
          anchorOffset={snapshot.signature.anchor}
          placement="top-start"
          onPlaced={onSignaturePlaced}
        >
          <span role="tooltip" id={assist.ids.signature}>
            {snapshot.signature.parts.map((part, i) => (
              <span key={i} className={part.arg === undefined ? undefined : `formula-signature-arg${part.current === true ? ' is-current' : ''}`}>
                {part.text}
              </span>
            ))}
          </span>
        </PortaledAutocomplete>
      )}
      {snapshot.picker !== null && (snapshot.picker.rows.length > 0 || snapshot.picker.answered) && (
        <FormulaPicker assist={assist} el={el} picker={snapshot.picker} gap={snapshot.signature === null ? undefined : pickerGap} />
      )}
    </>
  )
}

/** The list (2.5): functions and words, then nodes, then the near rows; a group's label only when both groups have rows. */
function FormulaPicker({ assist, el, picker, gap }: { assist: FormulaAssistHandle; el: HTMLElement; picker: FormulaAssistPicker; gap: number | undefined }) {
  const numbers = useWorkspaceSetting('numbers')
  const options = useMemo(() => formulaOptionsOfNumbers(numbers), [numbers])
  const { itemRefs } = useSelectedInView(picker.highlight)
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
              <FormulaPickerRow
                row={row}
                index={i}
                selected={i === picker.highlight}
                preview={picker.previews.get(row.key)}
                options={options}
                assist={assist}
                itemRefs={itemRefs}
              />
            </Fragment>
          )
        })}
      </div>
    </PortaledAutocomplete>
  )
}

/**
 * One row of the list, drawn again only when what it shows changed: the
 * list keeps its rows while a word narrows to the same ones, so a key that
 * moves the highlight draws the two rows it moved between.
 */
const FormulaPickerRow = memo(function FormulaPickerRow({
  row,
  index,
  selected,
  preview,
  options,
  assist,
  itemRefs,
}: {
  row: Row
  index: number
  selected: boolean
  preview: FormulaPreview | undefined
  options: FormulaOptions
  assist: FormulaAssistHandle
  itemRefs: { current: Array<HTMLButtonElement | null> }
}) {
  const value = rowValue(row, preview, options)
  return (
    <PopupRow
      selected={selected}
      rowRef={(r) => {
        itemRefs.current[index] = r
      }}
      optionId={assist.ids.option(row.key)}
      onPick={() => {
        assist.assist()?.pick(index)
      }}
      onHover={() => {
        assist.assist()?.hover(index)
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
  )
})
