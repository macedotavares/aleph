// What the @ menu says of a node the others in a shared node don't have
// (docs/plans/network.md, rule 11): a sentence there that names it shows them
// a grey pill, and never its name.

import type { BlockWithPlacement } from '@aleph/shared'
import { namesInWords } from '../lib/field-offer-words.js'
import { windowSharedNodes } from '../services/shared-nodes.js'

type Hint = (found: BlockWithPlacement | null) => string | undefined

const NO_HINT: Hint = () => undefined

/** For a row of the shared node `node`: "Bob Tan sees: private node" for a node someone else in it doesn't have. Nothing for any other row. */
export function usePrivateHint(node: string | undefined): Hint {
  const store = windowSharedNodes()
  const details = node === undefined ? undefined : store.detailsOf(node)
  if (details === undefined) return NO_HINT
  const others = details.members.filter((member) => member.person !== details.you)
  return (found) => {
    if (found === null) return undefined
    // The nearest shared node over it: whoever is in that one has it.
    const over = [found.block.id, ...(found.ancestors ?? []).map(({ blockId }) => blockId).reverse()]
    const held = over.map((id) => store.detailsOf(id)).find((one) => one !== undefined)
    const without = others.filter((other) => held?.members.some((member) => member.person === other.person) !== true)
    if (without.length === 0) return undefined
    const names = namesInWords(without.map((member) => member.name ?? member.handle ?? 'someone'))
    return `${names} ${without.length === 1 ? 'sees' : 'see'}: private node`
  }
}
