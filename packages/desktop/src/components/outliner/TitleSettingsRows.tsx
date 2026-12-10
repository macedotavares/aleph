import { useMemo } from 'react'
import { usePropertyDefinitionMode, usePropertyDefinitionSetBy } from '../../contexts/PropertyDefinitionsContext.js'
import { useChildren } from '../../hooks/useChildren.js'
import { definitionRows, useOwnRowsArrive } from '../../lib/definition-rows.js'
import { OutlineItem } from '../OutlineItem.js'
import { PropertySettingsRows } from '../PropertySettingsRows.js'
import type { OnHoist } from './types.js'

/**
 * A definition's settings under its page's title, with the rows that belong
 * to a setting drawn under it (`lib/definition-rows.ts`): its search under
 * Values · Nodes, its Options under Values · Fixed options. The page's list
 * leaves them out (`OutlinerInnerBody`); each is an `OutlineItem`, as it is
 * under the field's row (rule §10).
 */
export function TitleSettingsRows({ blockId, ancestorIds, onHoist }: { blockId: string; ancestorIds: string[]; onHoist: OnHoist }) {
  const mode = usePropertyDefinitionMode(blockId)
  const setBy = usePropertyDefinitionSetBy(blockId)
  // The page's own list, the one its rows come from, read whatever the choice,
  // so a choice of Values finds it read.
  const { items, loading } = useChildren(blockId, mode !== null)
  const { values: own, under } = useMemo(() => definitionRows(mode, setBy, items, true), [mode, setBy, items])
  const arrives = useOwnRowsArrive(under, mode !== null && !loading)
  const ancestorKey = ancestorIds.join('/')
  const valuesRows = useMemo(() => {
    if (own.length === 0) return undefined
    const rowAncestors = [...(ancestorKey === '' ? [] : ancestorKey.split('/')), blockId]
    return {
      keys: own.map((row) => row.placement.id),
      rows: own.map((row, index) => (
        <OutlineItem
          key={row.block.id}
          item={row}
          parentBlockId={blockId}
          parentKind={null}
          tagContext={null}
          grandparentBlockId={null}
          // The list as the file holds it, as the page's rows have it; the
          // row above is the one drawn above.
          siblings={items}
          selfIndex={items.indexOf(row)}
          viewPrev={own[index - 1] ?? null}
          drawnSiblings={own}
          ancestorIds={rowAncestors}
          onHoist={onHoist}
        />
      )),
      arrives,
    }
  }, [own, items, ancestorKey, blockId, onHoist, arrives])
  return <PropertySettingsRows propertyId={blockId} valuesRows={valuesRows} />
}
