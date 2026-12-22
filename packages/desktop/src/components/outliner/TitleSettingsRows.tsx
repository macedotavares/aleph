import { useMemo } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { usePropertyDefinitionMode, usePropertyDefinitionSetBy } from '../../contexts/PropertyDefinitionsContext.js'
import { useBuildsText } from '../../contexts/TagColorsContext.js'
import { useChildren } from '../../hooks/useChildren.js'
import { definitionRows, tagTextRows, useOwnRowsArrive } from '../../lib/definition-rows.js'
import { OutlineItem } from '../OutlineItem.js'
import { PropertySettingsRows, type SettingRows } from '../PropertySettingsRows.js'
import { TagSettingsRows } from '../TagSettingsRows.js'
import type { OnHoist } from './types.js'

interface TitleSettingsProps {
  blockId: string
  ancestorIds: string[]
  onHoist: OnHoist
}

/**
 * A definition's settings under its page's title, with the rows that belong
 * to a setting drawn under it (`lib/definition-rows.ts`): its search under
 * Values · Nodes, its Options under Values · Fixed options. The page's list
 * leaves them out (`OutlinerInnerBody`); each is an `OutlineItem`, as it is
 * under the field's row (rule §10).
 */
export function TitleSettingsRows({ blockId, ancestorIds, onHoist }: TitleSettingsProps) {
  const mode = usePropertyDefinitionMode(blockId)
  const setBy = usePropertyDefinitionSetBy(blockId)
  // The page's own list, the one its rows come from, read whatever the choice,
  // so a choice of Values finds it read.
  const { items, loading } = useChildren(blockId, mode !== null)
  const { values: own, under } = useMemo(() => definitionRows(mode, setBy, items, true), [mode, setBy, items])
  const arrives = useOwnRowsArrive(under, mode !== null && !loading)
  const valuesRows = useTitleOwnRows({ blockId, ancestorIds, onHoist }, items, own, arrives)
  return <PropertySettingsRows propertyId={blockId} valuesRows={valuesRows} />
}

/**
 * A tag's settings under its page's title, its formula that builds its rows'
 * text drawn under Text while Text is Formula (backlog #31,
 * `tagTextRows`), as it is under the tag's row. The page's list leaves it
 * out (`usePageRows`).
 */
export function TitleTagSettingsRows({ blockId, ancestorIds, onHoist }: TitleSettingsProps) {
  const builds = useBuildsText(blockId)
  const { items, loading } = useChildren(blockId, true)
  const { values: own, under } = useMemo(() => tagTextRows(builds, items, true), [builds, items])
  const arrives = useOwnRowsArrive(under, !loading)
  const textRows = useTitleOwnRows({ blockId, ancestorIds, onHoist }, items, own, arrives)
  return <TagSettingsRows tagId={blockId} textRows={textRows} />
}

/** A setting's own rows under a page's title, each an `OutlineItem` of the page's list, with their keys for the visible-rows model. */
function useTitleOwnRows(
  { blockId, ancestorIds, onHoist }: TitleSettingsProps,
  items: BlockWithPlacement[],
  own: BlockWithPlacement[],
  arrives: boolean,
): SettingRows | undefined {
  const ancestorKey = ancestorIds.join('/')
  return useMemo(() => {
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
}
