// The words that stand among the rows of another person's node, in place of
// what Aleph can't show of it (`node-index.ts`). They are rows of the node's
// index, so the main process writes them; every other string of another
// person's node is the window's (`src/lib/remote-words.ts`). Both follow
// docs/voice-and-words.md.

import { DEPTH_MOST, NODE_BLOCKS_MOST, TREE_READ_MOST, type RemoteState, type RemoteUnder } from '@aleph/shared'

const digits = (count: number): string => count.toLocaleString('en')

const UNSHOWN: Partial<Record<RemoteState, string>> = {
  removed: 'The computer that signed this node was removed from its author’s devices, so Aleph doesn’t show it.',
  newer: 'This node is written in a newer form than this Aleph reads. Update Aleph to read it.',
  'too-large': 'This node is too large for Aleph to show. Open the link to read it.',
  'too-many-signers': 'This node’s author signs with more computers than Aleph checks, so Aleph doesn’t show it.',
}

/** The row in place of a node that can't be shown. */
export const unshownWords = (state: RemoteState): string => UNSHOWN[state] ?? 'This node’s signature doesn’t match its author’s key, so Aleph doesn’t show it.'

/** The row that ends a list Aleph read or keeps only a part of. */
export const OVER: Record<Exclude<RemoteUnder['over'], 'none'>, string> = {
  answer: `Aleph reads ${digits(TREE_READ_MOST)} nodes at a time. Open the link for the rest.`,
  kept: `Aleph keeps ${digits(NODE_BLOCKS_MOST)} nodes of one published node. Open the link for the rest.`,
}

/** The row in place of the rows past the last level Aleph shows. */
export const DEEPER = `Aleph shows ${digits(DEPTH_MOST)} levels of a published node. Open the link for the rest.`

/** The row in place of a list whose instance didn't answer. */
export const unreadWords = (domain: string): string => `${domain} didn’t answer, so these nodes can’t be read yet.`
