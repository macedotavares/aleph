// What the @ menu and the formula picker say of a node the others in a shared node don't have
// (docs/plans/network.md, rule 11): a mention of it there shows them a grey
// "private node" pill, and never its name.

import type { BlockWithPlacement } from '@aleph/shared'
import { namesInWords } from '../lib/name-words.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { othersOf, useSharedNode } from './useSharedNode.js'

/** What the line says of a node found: undefined for one everyone in the shared node has. */
type PrivateHint = (found: Pick<BlockWithPlacement, 'sharedNode'> | null) => string | undefined

/**
 * The hint for a row of the shared node `node`: "Bea Sousa sees: private
 * node" for a node she doesn't have, and up to three names. Nothing for any
 * other row, nor for a day, which every workspace names alike.
 */
export function usePrivateHint(node: string | undefined): PrivateHint {
  const view = useSharedNode(node ?? '')
  return (found) => {
    if (view === null || found === null) return undefined
    // The shared node that holds it says who has it, as the index answered (`BlockWithPlacement.sharedNode`).
    const holds = found.sharedNode === undefined ? undefined : windowSharedNodes().detailsOf(found.sharedNode)
    const without = othersOf(view).filter((other) => holds?.members.some((member) => member.person === other.person) !== true)
    if (without.length === 0) return undefined
    return `${namesInWords(without.map((member) => member.name))} ${without.length === 1 ? 'sees' : 'see'}: private node`
  }
}
