import { useCallback } from 'react'
import { formatPropertyName, type SetFieldReceipt } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { rememberAction, type LastAction } from '../lib/last-action.js'
import { showToast } from '../lib/toast.js'
import { historyStore } from '../services/history/index.js'
import { localDataService } from '../services/local-data-service.js'

/**
 * A property and the value it is set to, as the rows' toolbar picked them and
 * Repeat remembers them; `make` is a new property's name, its id still to come.
 */
export type FieldSet = Omit<Extract<LastAction, { kind: 'field' }>, 'kind' | 'propertyId'> & { propertyId: string | null; make?: string }

/**
 * A property set to one value on every block that can take it, one call and
 * one undo step (backlog #2143, docs/plans/properties-on-a-selection.md): the
 * rows' toolbar's write, and Repeat's (#144, part 2), through
 * `set_field_on_blocks` alone. With two blocks or more a toast says how many
 * took it, as the rows stay closed. Resolves to the receipt; the caller
 * refreshes the views.
 */
export async function setFieldOnBlocks(blockIds: readonly string[], set: FieldSet): Promise<SetFieldReceipt> {
  const { propertyId, make, name, value, refBlockId, label } = set
  const ids = [...new Set(blockIds)]
  const request = { propertyId, blockIds: ids, value, refBlockId, ...(make === undefined ? {} : { make }) }
  const receipt = await historyStore.batch('set-field', () => localDataService.setFieldOnBlocks(request), ids[0] ?? null)
  if (receipt.propertyId !== null) rememberAction({ kind: 'field', propertyId: receipt.propertyId, name, value, refBlockId, label })
  if (receipt.asked > 1) showToast(setWords(formatPropertyName(name), receipt.rows.length, receipt.asked))
  return receipt
}

/** What the toast says of a property set on `asked` nodes, `changed` of which took it. */
function setWords(name: string, changed: number, asked: number): string {
  if (changed === 0) return `${name} wasn’t set. None of these nodes can take it.`
  const all = asked.toLocaleString('en')
  return `Set ${name} on ${changed === asked ? all : `${changed.toLocaleString('en')} of ${all}`} nodes`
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
