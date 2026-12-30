// Placing a shared node from the window (docs/plans/network-1-people.md, 1b.2).
// The node's home stays under the Shared node, where Network lists it, so a
// gesture that would move such a row makes one more place for the node and
// leaves the home alone.

import { SHARED_BLOCK_ID } from '@aleph/org'
import { ANCHOR_LABELS, LAST_POSITION } from '@aleph/shared'
import { formatBlockLabel } from '../lib/calendar.js'
import { errorWords } from '../lib/error-words.js'
import { cutName } from '../lib/name-words.js'
import { showToast } from '../lib/toast.js'
import { localDataService } from '../services/local-data-service.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { tabDropWords } from './tab-drop.js'

/** Whether a row under `parentId` stands at a shared node's home, under the Shared node. */
export function atSharedHome(parentId: string | null | undefined): boolean {
  return parentId === SHARED_BLOCK_ID
}

/** Whether a drag started in Network: every row it carries stands at a shared node's home. */
export function placingDrag(startParents: readonly string[]): boolean {
  return startParents.length > 0 && startParents.every((parent) => atSharedHome(parent))
}

/** Whether someone else shared the node `nodeId` with this person, as the window's store reads it. */
function sharedWithYou(nodeId: string): boolean {
  const node = windowSharedNodes().detailsOf(nodeId)
  return node !== undefined && node.owner !== node.you
}

/** Whether a paste of the node's address places it: pasted as clones, or alone on an empty row where someone else shared it. */
export function placesOnPaste(nodeId: string, at: 'before' | 'after' | 'replace', asClones: boolean): boolean {
  return asClones || (at === 'replace' && sharedWithYou(nodeId))
}

/**
 * The link a paste that places the node writes. A `ref` link keeps the Library
 * as a node's home. Someone else's node has its home under the Shared node, so
 * its link is an `id` link.
 */
export function pasteScheme(nodeId: string, asClones: boolean): 'id' | 'ref' {
  return asClones && !sharedWithYou(nodeId) ? 'ref' : 'id'
}

/** What a toast calls the node `id`: an anchor's label, else its name, cut to what a sentence holds. */
export async function placeName(id: string): Promise<string> {
  const anchor = ANCHOR_LABELS[id]
  if (anchor !== undefined) return anchor
  const { content } = await localDataService.getBlock(id)
  return cutName(formatBlockLabel(content)) || 'Untitled'
}

/** Whether the page of `id` is on screen in a pane. A side tab behind the one in front is laid out and hidden. */
export function pageInSight(id: string): boolean {
  return [...document.querySelectorAll<HTMLElement>('[data-page-id]')].some(
    (page) => page.dataset.pageId === id && page.getClientRects().length > 0 && getComputedStyle(page).visibility !== 'hidden',
  )
}

/**
 * Places each node at the end of `destination`, and says what happened in one
 * toast: why a place was refused, else where the nodes went and which the
 * destination held already. It says nothing of places made on a page on
 * screen. Returns the first refusal, after the other nodes have had their turn.
 */
export async function placeRowsFromHome(nodes: readonly string[], destination: string, open: (blockId: string) => void): Promise<{ error: unknown } | null> {
  let landed = 0
  let held = 0
  let refusal: { error: unknown } | null = null
  for (const node of nodes) {
    try {
      if ((await localDataService.getChildUnder(destination, node)) !== null) {
        held++
        continue
      }
      await localDataService.createPlacement(node, destination, LAST_POSITION)
      landed++
    } catch (error) {
      console.error('a place refused', error)
      refusal ??= { error }
    }
  }
  if (refusal !== null) showToast(errorWords(refusal.error, 'Aleph couldn’t place that node there.'), [], { failed: true })
  else if (landed === 0) showToast(tabDropWords(await placeName(destination), 0, held, true))
  else if (!pageInSight(destination)) {
    const words = tabDropWords(await placeName(destination), landed, held, true)
    showToast(words, [
      {
        label: 'Show',
        run: () => {
          open(destination)
        },
      },
    ])
  }
  return refusal
}

/**
 * `placeRowsFromHome` for one node. A refusal is thrown once the toast has said
 * why, so that a caller doesn't follow the node to a page that lacks it.
 */
export async function placeFromHome(node: string, destination: string, open: (blockId: string) => void): Promise<void> {
  const refusal = await placeRowsFromHome([node], destination, open)
  if (refusal !== null) throw refusal.error
}
