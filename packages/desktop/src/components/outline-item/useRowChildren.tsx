// The rows under this one: listing, windowing, settings rows and drawing a child.
// Split out of OutlineItem.tsx (code health, CH3 step 4): the code is moved as it was.
import { countTasks } from '../../lib/task.js'
import { entryRowKeys, viewEntries } from '../../lib/view-rows.js'
import { useOwnRowsArrive } from '../../lib/definition-rows.js'
import { useMemo } from 'react'
import { ShowMoreRows } from '../ShowMoreRows.js'
import { LIST_FIRST_WINDOW, FIELDS_KIND, present } from '@aleph/shared'
import { isDrawnTemplate } from '../../lib/tag-slots.js'
import { AddBlockRow } from '../AddBlockRow.js'
import { typeHeldKeysInto } from '../../lib/held-keys.js'
import type { OutlineItemProps } from './row-shared'
import type { useRowShape } from './useRowShape'
import type { useRowStructure } from './useRowStructure'
import { NO_KEYS, addFieldKey } from './row-shared'

export function useRowChildren(props: OutlineItemProps, fromShape: ReturnType<typeof useRowShape>, fromStructure: ReturnType<typeof useRowStructure>) {
  const { item, parentBlockId } = props
  const { effectiveCollapseKey, hasDefinitionRows, hasSettingsRows, readOnly } = fromShape
  const {
    addTagSlotRow,
    children,
    childrenHeld,
    childrenLoading,
    collapsed,
    definitionMode,
    hasChildren,
    isSearchKind,
    moreChildren,
    ownRows,
    readsChildren,
    rowFacts,
    slotKind,
    storedChildren,
    wantChildren,
  } = fromStructure

  // How many of the tasks directly under this row are done (O8), on any row
  // that has some, open or collapsed: "2/5", right after the text.
  // A closed row its list brought counts its tasks from its facts.
  // A long list held in part counts from its facts too: its rows aren't all here.
  const taskCount = isSearchKind || (readsChildren && !childrenLoading && moreChildren === 0) ? countTasks(children) : (rowFacts?.tasks ?? countTasks(children))
  const taskCountLabel = taskCount.total > 0 ? `${taskCount.done}/${taskCount.total}` : undefined

  // The children as the view lays them out (V1), and their keys in that
  // order for the visible-rows model (`lib/visible-rows.ts`): registered
  // from inside the row's body by `<RowList>`, so they sit under this row.
  const listedChildren = ownRows.listed
  const entries = viewEntries(listedChildren)
  const moreKey = `stop:more:${item.block.id}`
  // A list held as its first rows and a run at its end (a Tab into it,
  // EA10, §4): the press for the rows between stands between them. Counted
  // among the rows drawn here, less a field's own drawn under its settings.
  const heldFirstRun = moreChildren > 0 && childrenHeld.runs.length > 1 && present(childrenHeld.runs[0])[0] === 0 ? present(childrenHeld.runs[0])[1] : null
  const firstRun =
    heldFirstRun === null || listedChildren === children ? heldFirstRun : children.slice(0, heldFirstRun).filter((c) => listedChildren.includes(c)).length
  // The setting a field's own rows are drawn under, while they are drawn (`under` is null with none).
  const valuesUnder = collapsed || !hasSettingsRows ? null : ownRows.under
  const valuesKeys = valuesUnder === null ? NO_KEYS : ownRows.values.map((c) => c.placement.id)
  const valuesArrive = useOwnRowsArrive(valuesUnder, !collapsed && hasDefinitionRows && definitionMode !== null && !childrenLoading)
  const rowKeys = entryRowKeys(entries, item.block.id)
  const childKeys =
    hasChildren && !collapsed
      ? firstRun === null
        ? [...rowKeys, ...(moreChildren > 0 ? [moreKey] : [])]
        : [...rowKeys.slice(0, firstRun), moreKey, ...rowKeys.slice(firstRun)]
      : []
  // Select All reads the rest first (EA10, §4): its rows all show then.
  const childrenLength = childrenHeld.length
  const fillChildren = useMemo(
    () => (moreChildren > 0 ? () => wantChildren(0, childrenLength - 1, [[0, Number.MAX_SAFE_INTEGER]]) : null),
    [moreChildren, childrenLength, wantChildren],
  )
  const showMore =
    moreChildren > 0 ? (
      <ShowMoreRows
        stopKey={moreKey}
        count={Math.min(moreChildren, LIST_FIRST_WINDOW)}
        onShow={() => {
          const from = firstRun ?? storedChildren.length
          void wantChildren(from, from + LIST_FIRST_WINDOW - 1, [[0, Number.MAX_SAFE_INTEGER]])
        }}
      />
    ) : null
  // A tag's Fields and Template each end in their + row, open, on its page
  // and on the Tags page alike (docs/plans/tag-page-config-only.md). A
  // drawn Template's reads read-only and keeps it; a read-only outline's
  // written lists take none.
  const tagSlotAddRow =
    slotKind !== null && !collapsed && (!readOnly || isDrawnTemplate(item.block.id)) ? (
      slotKind === FIELDS_KIND ? (
        // Fields' + takes typing, the caret sent here after a field's pick: a
        // letter starts the next field with it, Enter adds an empty one, ↑/↓
        // and Escape leave (your answer of 2026-11-13). No stop for the
        // arrows passing by: a tag keeps its two, its row and its Fields.
        <>
          <AddBlockRow
            label="Add field"
            onAdd={() => addTagSlotRow(parentBlockId, slotKind, effectiveCollapseKey)}
            onType={(char) => {
              void typeHeldKeysInto(
                (editor) => editor.dataset.blockId !== undefined && editor.dataset.titleRow === undefined,
                () => addTagSlotRow(parentBlockId, slotKind, effectiveCollapseKey),
                char,
              )
            }}
            focusKey={addFieldKey(item.block.id)}
          />
        </>
      ) : (
        <AddBlockRow label="Add template content" onAdd={() => addTagSlotRow(parentBlockId, slotKind, effectiveCollapseKey)} />
      )
    ) : null

  return { childKeys, entries, fillChildren, firstRun, listedChildren, showMore, tagSlotAddRow, taskCountLabel, valuesArrive, valuesKeys }
}
