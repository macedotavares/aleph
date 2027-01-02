// Blocks of an invented author's node as the cache holds them, and the index
// made from them, for the tests of what an author's words may become
// (electron/main/remote/node-index.ts). Every name and text is invented.

import { remoteRowId, type PublishedBlock, type RemoteReference, type SignedBlock } from '@aleph/shared'
import { nodeHeadings, nodeIndex, type NodeCopy } from '../electron/main/remote/node-index.js'
import type { Ctx } from '../electron/main/services/context.js'

export const ANA = 'a'.repeat(64)
export const WALKS: RemoteReference = { domain: 'pub.example', author: ANA, id: 'walks' }
export const STAMP = '2026-12-24T10:00:00Z'

/** The id of Ana's row `id`. */
export const at = (id: string, author = ANA): string => remoteRowId({ ...WALKS, author, id })

/** A block as one passed its checks. Its text is its id unless given. */
export function signed(block: Partial<PublishedBlock> & { id: string }): SignedBlock {
  const body: PublishedBlock = { v: 1, author: ANA, content: block.id, created_at: STAMP, updated_at: STAMP, published_at: STAMP, ...block }
  return { block: body, sig: 'f'.repeat(128), signer: { device: 'd'.repeat(64), statement: {} as SignedBlock['signer']['statement'] } }
}

export function copyOf(blocks: readonly SignedBlock[], rest: Partial<NodeCopy> = {}): NodeCopy {
  return { reference: WALKS, domain: WALKS.domain, blocks: new Map(blocks.map((one) => [one.block.id, one])), unshown: new Map(), ends: new Map(), ...rest }
}

/** The index of a node of `blocks`. */
export async function indexOf(blocks: readonly SignedBlock[], rest: Partial<NodeCopy> = {}): Promise<Ctx> {
  return nodeIndex((await nodeHeadings(copyOf(blocks, rest))).headings)
}

/** Ana's node: two rows, a row under one of them, a tag, and a property of each of three types. */
export const WALKS_ROWS: readonly SignedBlock[] = [
  signed({
    id: 'walks',
    content: 'Walks to take',
    children: ['coast', 'hill'],
    tags: ['long walk'],
    properties: [
      { name: 'From', values: [{ type: 'date', raw: '<2026-11-26 Thu>' }] },
      { name: 'Ready', values: [{ type: 'boolean', raw: 'true' }] },
      { name: 'First', values: [{ type: 'free', raw: 'The coast path', refBlockId: 'coast' }] },
    ],
  }),
  signed({ id: 'coast', content: 'The coast path :nope:', children: ['tide'], task: 'todo' }),
  signed({ id: 'tide', content: 'Check the tide', note: 'Low at nine' }),
  signed({ id: 'hill', content: 'After [[id:coast][the coast]]', children: ['walks'] }),
]
