// The words that say what Aleph can't show of another person's published node
// (docs/voice-and-words.md), written once for the two places that say them: the
// line under a row, which the window writes (`packages/desktop/src/lib/remote-words.ts`),
// and the rows that stand in the node's own index, which the main process writes
// (docs/plans/network-2-links.md, section 8). Numbers come from
// `remote-limits.ts`, so a changed limit changes its words.

import { DEPTH_MOST, NODE_BLOCKS_MOST, TREE_READ_MOST } from './remote-limits.js'
import type { RemoteState } from './types/remote.js'

/** What a state's words are made of. */
export interface RemoteStateFacts {
  /** The instance asked, at the start of a sentence or inside one, as written. */
  where: string
  /** The author's name, their handle when the card has none, and "Its author" when neither is known. */
  Who: string
  /** The day of an unpublishing, a takedown or a leaving, with " on " before it, or nothing. */
  on: string
  /** When the copy shown was read, as a sentence ends with it ("at 14:05"), or null with no copy. */
  read: string | null
}

/** The line for each state, or null for a state that draws the node as it is (or the web link it was). */
export const REMOTE_STATE_LINES: Readonly<Record<RemoteState, (facts: RemoteStateFacts) => string | null>> = {
  reading: () => null,
  shown: () => null,
  'not-allowed': () => null,
  unreachable: ({ where, read }) =>
    read === null
      ? `${where} didn’t answer, so this node can’t be read yet. Aleph tries again when you come back to this page.`
      : `${where} didn’t answer. This is the copy read ${read}.`,
  unpublished: ({ Who, on }) => `${Who} unpublished this node${on}.`,
  withheld: ({ where }) => `${where} holds this node back, because the computer that signed it was removed from its author’s devices.`,
  'taken-down': ({ where, on }) => `The people who run ${where} took this node down${on}.`,
  left: ({ Who, where, on }) => `${Who} left ${where}${on}.`,
  unchecked: () => 'This node’s signature doesn’t match its author’s key, so Aleph doesn’t show it.',
  removed: () => 'The computer that signed this node was removed from its author’s devices, so Aleph doesn’t show it.',
  newer: () => 'This node is written in a newer form than this Aleph reads. Update Aleph to read it.',
  missing: ({ where }) => `${where} has no node at this address.`,
  'not-instance': ({ where }) => `${where} didn’t answer as an Aleph instance.`,
  'too-large': () => 'This node is too large for Aleph to show. Open the link to read it.',
  'too-many-signers': () => 'This node’s author signs with more computers than Aleph checks, so Aleph doesn’t show it.',
}

const digits = (count: number): string => count.toLocaleString('en')

/** The lines under a node's rows when some are missing, each sending the reader to the public page for the rest. */
export const REMOTE_OVER = {
  /** The instance's answer was cut at the most one read takes. */
  answer: `Aleph reads ${digits(TREE_READ_MOST)} nodes at a time. Open the link for the rest.`,
  /** The reader's Aleph stopped keeping this node's rows. */
  kept: `Aleph keeps ${digits(NODE_BLOCKS_MOST)} nodes of one published node. Open the link for the rest.`,
  /** The rows went deeper than Aleph draws. */
  depth: `Aleph shows ${digits(DEPTH_MOST)} levels of a published node. Open the link for the rest.`,
}
