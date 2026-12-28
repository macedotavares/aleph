// The rows a shared node's link was pasted on, alone (docs/plans/network.md,
// rule 16), until the node comes to each. The row holds whose node it is
// meanwhile, and under it a line says what it waits for or why it stays as it
// is (`components/PastedLinkLine.tsx`). The link lets whoever holds it in, so
// it is written nowhere and kept nowhere: the request made from it is the main
// process's, and a row is known here by its block, for as long as the window
// is open.

import { formatOrgLink, type PublicKeyHex, type SharedJoin, type SharedNodeDetails } from '@aleph/shared'
import { bridgeBump } from './data-version-bridge.js'
import { recordAddressAsClone } from './history/index.js'
import { localDataService } from './local-data-service.js'
import { windowSharedNodes } from './shared-nodes.js'

/** Pastes `text` as clones in the row's place with the caret, as its own paste would; undefined once its editor is left. */
type PasteHere = (text: string) => Promise<boolean> | undefined

export interface PastedLink {
  blockId: string
  /** What the row reads until the node comes. */
  typed: string
  room: PublicKeyHex
  /** When it was pasted. */
  at: number
  /** Why the request was never sent; null for one that was. */
  refused: string | null
  pasteHere: PasteHere
}

const rows = new Map<string, PastedLink>()
const listeners = new Set<() => void>()
const changed = (): void => {
  for (const listener of [...listeners]) listener()
}

export const subscribePastedLinks = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const pastedLinkAt = (blockId: string): PastedLink | null => rows.get(blockId) ?? null

/** A row waits for the node of a link, or for another link than before. */
export function waitAtRow(link: PastedLink): void {
  rows.set(link.blockId, link)
  changed()
}

/** The row waits no longer: the node came, or the person changed their mind. */
export function leaveRow(blockId: string): void {
  if (rows.delete(blockId)) changed()
}

/** The rows that wait for the node of `room`. */
export const rowsWaitingFor = (room: string): PastedLink[] => [...rows.values()].filter((row) => row.room === room)

/** The request a row waits on, as the main process last told of it. */
export const joinOf = (room: string): SharedJoin | undefined =>
  windowSharedNodes()
    .joins()
    .find((join) => join.room === room)

/** A row that is or was `typed`, rewritten as `text` with no paste, as one step. */
export async function rewriteRow(blockId: string, typed: string, text: string): Promise<boolean> {
  const row = await localDataService.getBlockRow(blockId)
  if (row?.block.content !== typed) return false
  await localDataService.updateBlock(blockId, text, null)
  bridgeBump()
  return true
}

/**
 * The node put where its link was pasted: in the row's place while the row
 * still reads as the paste left it, after the row once something was written
 * in it. Where the node can't stand, beside another place of it or inside
 * itself, the row becomes a link to it. False for a row that was emptied or
 * taken away, which says the person no longer wants it there.
 */
export async function putNodeAtRow(link: PastedLink, node: Pick<SharedNodeDetails, 'node'>, title: string): Promise<boolean> {
  leaveRow(link.blockId)
  const row = await localDataService.getBlockRow(link.blockId)
  if (row?.placement == null || row.block.content.trim() === '') return false
  const text = formatOrgLink(node.node, title, 'ref')
  const paste = async (kind: 'replace' | 'after'): Promise<boolean> => {
    const placementId = row.placement.id
    const pasted = await localDataService.pasteRows({ target: { kind, placementId }, payload: null, text, asClones: true })
    return pasted.rows.length > 0
  }
  try {
    if (row.block.content !== link.typed) return await paste('after')
    const placed = await recordAddressAsClone(
      { blockId: link.blockId, typed: link.typed, before: '' },
      'replace',
      async () => (await link.pasteHere(text)) ?? paste('replace'),
    )
    return placed || (await rewriteRow(link.blockId, link.typed, formatOrgLink(node.node, title)))
  } finally {
    bridgeBump()
  }
}
