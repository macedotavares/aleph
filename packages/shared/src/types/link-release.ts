// What a node's link for viewing opens (docs/formats/shared-node.md, The release a link opens): the
// node as its owner last released it, in one piece that one signature covers.

import type { PublishedBlock } from './published.js'

/** The most bytes of text a reader takes out of a release's seal, so that a small one can't fill their memory. */
export const LINK_RELEASE_TEXT_BYTES = 256 * 1024 * 1024

/** A release as it is sealed. Its blocks are the bodies a public release would sign, and carry no signature, so no instance takes one as public. */
export interface LinkRelease {
  v: 1
  /** The release's number, from 1. A reset seals the same release again, under its own number. */
  number: number
  released_at: string // '2027-01-02T10:15:00Z'
  /** The node first, and then every block under it, each once. */
  blocks: PublishedBlock[]
}

/**
 * Why a reader refused a release: its bytes aren't the ones the answer names, the link doesn't open its key, or the key
 * its bytes; what they hold is no release; its number is another than the answer's; or a block isn't the node's.
 */
export type LinkReleaseRefusal = 'wrong-digest' | 'wrong-key' | 'malformed' | 'wrong-number' | 'wrong-node'
export type LinkReleaseCheck = { ok: true; release: LinkRelease } | { ok: false; reason: LinkReleaseRefusal }
