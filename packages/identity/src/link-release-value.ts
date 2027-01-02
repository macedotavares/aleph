import {
  linkReleaseProblems,
  type LinkAnswer,
  type LinkRelease,
  type LinkReleaseCheck,
  type PublicKeyHex,
  type PublishedBlock,
  type RoomOpen,
} from '@aleph/shared'

// Kept free of Node, because the page that unlocks a link asks it too (`browser/`).

/** Whether `blocks` are `node` and what is under it: the node first, each block by `author`'s key, none twice, and each reached from the node by the rows the blocks name, none of which is missing. */
export function areBlocksOf({ node, author: by }: { node: string; author: PublicKeyHex }, blocks: readonly PublishedBlock[]): boolean {
  const byId = new Map(blocks.map((block) => [block.id, block]))
  if (blocks[0]?.id !== node || byId.size !== blocks.length || blocks.some(({ author }) => author !== by)) return false
  const reached = new Set([node])
  // A set walked while it grows gives each id added to it its turn.
  for (const id of reached) {
    const block = byId.get(id)
    if (block === undefined) return false
    for (const child of block.children ?? []) reached.add(child)
  }
  return reached.size === blocks.length
}

/** The release that `value`, the JSON of an opened piece, is, where it is the one `answer` names and of the node `open` names. */
export function releaseIn(value: unknown, open: RoomOpen, answer: Extract<LinkAnswer, { opens: 'release' }>): LinkReleaseCheck {
  if (linkReleaseProblems(value).length > 0) return { ok: false, reason: 'malformed' }
  const release = value as LinkRelease
  if (release.number !== answer.release) return { ok: false, reason: 'wrong-number' }
  return areBlocksOf({ node: open.node, author: open.subject }, release.blocks) ? { ok: true, release } : { ok: false, reason: 'wrong-node' }
}
