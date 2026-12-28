import { useCallback, useMemo } from 'react'
import { type Block, type BlockWithPlacement } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { rowListLayout, type ListLayout } from '../contexts/ListLayoutContext.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { keepTab, useChosenTab } from '../lib/chosen-tab.js'
import { viewEntries } from '../lib/view-rows.js'
import { createRowAt } from '../lib/new-row.js'

/** A node's children as tabs: the strip's rows, the open one, and how to choose or add one. */
export interface TabsOfNode {
  rows: readonly BlockWithPlacement[]
  chosenId: string | null
  choose: (tabId: string) => void
  /** + Add tab; null where none is made. */
  add: (() => Promise<void>) | null
}

/**
 * A node's children as its view lays them out (docs/plans/page-layouts.md),
 * for a page and for a row alike: the layout, and as tabs, the strip's rows
 * in the view's order, the chosen one, and + Add tab (an empty child at the
 * list's end, chosen, its heading taking the caret). `canAdd` is
 * false where no row is made (a search node's results, a read-only view).
 */
export function useNodeTabs(
  node: Pick<Block, 'id' | 'view'> | null | undefined,
  nodeId: string,
  items: readonly BlockWithPlacement[],
  canAdd: boolean,
): { layout: ListLayout | null; chosen: BlockWithPlacement | null; tabs: TabsOfNode | null } {
  const layout = rowListLayout(node)
  const tabbed = layout?.layout === 'tabs'
  const rows = useMemo(() => (tabbed ? viewEntries(items).flatMap((e) => (e.kind === 'row' ? [e.item] : [])) : []), [tabbed, items])
  const { chosen, choose } = useChosenTab(tabbed ? nodeId : null, rows)
  const ctx = useOutlinerContext()
  const { bump } = useDataVersion()
  const add = useCallback(async () => {
    const made = await createRowAt(nodeId, { end: 'last' })
    keepTab(nodeId, made.block.id)
    bump()
    ctx.requestFocus(made.block.id)
  }, [nodeId, bump, ctx])
  const tabs = useMemo(
    () => (tabbed ? { rows, chosenId: chosen?.block.id ?? null, choose, add: canAdd ? add : null } : null),
    [tabbed, rows, chosen, choose, canAdd, add],
  )
  return { layout, chosen, tabs }
}
