import { useCallback } from 'react'
import type { SetFieldReceipt } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { rememberAction, type LastAction } from '../lib/last-action.js'
import { showToast } from '../lib/toast.js'
import { historyStore } from '../services/history/index.js'
import { localDataService } from '../services/local-data-service.js'

/** A property and the value it is set to, as the rows' toolbar picked them and Repeat remembers them. */
export type FieldSet = Omit<Extract<LastAction, { kind: 'field' }>, 'kind'>

/**
 * A property set to one value on every block that has it, one call and one
 * undo step (backlog #112, docs/plans/rows-toolbar.md, part 3): the rows'
 * toolbar's write, and Repeat's (#144, part 2), through `set_field_on_blocks`
 * alone. A block that lacks the property is skipped (your answer of
 * 2026-12-12), and when one is, a toast says how many changed: "Set Due on
 * 4 of 6 nodes". Resolves to the receipt; the caller refreshes the views.
 */
export async function setFieldOnBlocks(blockIds: readonly string[], set: FieldSet): Promise<SetFieldReceipt> {
  const { propertyId, value, refBlockId } = set
  const ids = [...new Set(blockIds)]
  const receipt = await historyStore.batch(
    'set-field',
    () => localDataService.setFieldOnBlocks({ propertyId, blockIds: ids, value, refBlockId }),
    ids[0] ?? null,
  )
  rememberAction({ kind: 'field', ...set })
  const changed = receipt.rows.length
  if (changed > 0 && changed < receipt.asked) {
    showToast(`Set ${set.name} on ${changed.toLocaleString('en')} of ${receipt.asked.toLocaleString('en')} nodes`)
  }
  return receipt
}

/** `setFieldOnBlocks`, with the views refreshed once it lands. */
export function useSetField(): (blockIds: readonly string[], set: FieldSet) => Promise<SetFieldReceipt> {
  const { bump } = useDataVersion()
  return useCallback(
    async (blockIds: readonly string[], set: FieldSet) => {
      const receipt = await setFieldOnBlocks(blockIds, set)
      bump()
      return receipt
    },
    [bump],
  )
}
