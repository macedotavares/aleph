// The rows' toolbar's calls to the main process (backlog #112,
// docs/plans/rows-toolbar.md, parts 2 and 3), beside the bridge's others in
// `ipc.ts`, through its one `invoke`.

import type { SelectionFacts, SetFieldReceipt, SetFieldRequest, TaggedBlock } from '@aleph/shared'
import { invoke } from './ipc.js'

/** A tag on every one of several blocks that lacks it, in one call: Add tag on a selection. */
export async function addTagToBlocks(tag: string, blockIds: string[]): Promise<TaggedBlock[]> {
  return invoke<TaggedBlock[]>('add_tag_to_blocks', { tag, blockIds })
}

/** The tags and the properties several blocks hold, read in one call: the toolbar's pickers. */
export async function selectionFacts(blockIds: string[]): Promise<SelectionFacts> {
  return invoke<SelectionFacts>('selection_facts', { blockIds })
}

/** A property set on every one of several blocks that has it, in one call, and its undo. */
export async function setFieldOnBlocks(request: SetFieldRequest): Promise<SetFieldReceipt> {
  return invoke<SetFieldReceipt>('set_field_on_blocks', { request })
}

export async function undoSetFieldOnBlocks(receipt: SetFieldReceipt): Promise<void> {
  return invoke<undefined>('undo_set_field_on_blocks', { receipt })
}
