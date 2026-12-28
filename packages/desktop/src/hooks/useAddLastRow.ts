import { useCallback } from 'react'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { createRowAt } from '../lib/new-row.js'

/** A click on the + row that ends a list drawn away from its page's own (a portal's, a grid of cards): an empty row last under `parentId`, the caret in it. */
export function useAddLastRow(parentId: string): () => Promise<void> {
  const ctx = useOutlinerContext()
  const { bump } = useDataVersion()
  return useCallback(async () => {
    const made = await createRowAt(parentId, { end: 'last' })
    bump()
    ctx.requestFocus(made.block.id)
  }, [parentId, bump, ctx])
}
