// What a row's reference count is made of, and its counts with nothing left
// out: their calls to the main process, beside the bridge's others in
// `ipc.ts`, through its one `invoke`.

import type { ReferenceParts } from '@aleph/shared'
import { invoke } from './ipc.js'

/** What the block's reference count is made of, for the badge's tooltip. */
export function referenceParts(blockId: string): Promise<ReferenceParts> {
  return invoke<ReferenceParts>('reference_parts', { blockId })
}

/**
 * Every reference of the block, the links of an unplaced shared node's rows
 * with them, which the count a person sees leaves out: what a merge asks
 * before it trashes the block.
 */
export function everyReferenceCount(blockId: string): Promise<number> {
  return invoke<number>('get_reference_count', { id: blockId, every: true })
}

/**
 * Every place of the block, those inside an unplaced shared node with them,
 * which the count a row shows leaves out: what the main process asks before
 * it turns a link alone on a row into a place of its node (`convertToClone`).
 */
export function everyPlaceCount(blockId: string): Promise<number> {
  return invoke<number>('get_place_count', { id: blockId, every: true })
}
