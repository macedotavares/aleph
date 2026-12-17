// What a row's reference count is made of: its call to the main process,
// beside the bridge's others in `ipc.ts`, through its one `invoke`.

import type { ReferenceParts } from '@aleph/shared'
import { invoke } from './ipc.js'

/** What the block's reference count is made of, for the badge's tooltip. */
export function referenceParts(blockId: string): Promise<ReferenceParts> {
  return invoke<ReferenceParts>('reference_parts', { blockId })
}
