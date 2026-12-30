// Placing a shared node from the window (docs/plans/network-1-people.md, 1b.2).
// The node's home stays under the Shared node, where Network lists it, so a
// gesture that would move such a row makes one more place for the node and
// leaves the home alone.

import { SHARED_BLOCK_ID } from '@aleph/org'
import { ANCHOR_LABELS, LAST_POSITION } from '@aleph/shared'
import { formatBlockLabel } from '../lib/calendar.js'
import { errorWords } from '../lib/error-words.js'
import { cutName } from '../lib/name-words.js'
import { showToast, type ToastAction } from '../lib/toast.js'
import { localDataService } from '../services/local-data-service.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { wouldCreateCycle } from './drop-cycle.js'
import { INSIDE_ITSELF, PLACE_REFUSED, tabDropWords } from './tab-drop.js'

/** Whether a row under `parentId` stands at a shared node's home, under the Shared node. */
export function atSharedHome(parentId: string | null | undefined): boolean {
  return parentId === SHARED_BLOCK_ID
}

/** Whether a drag started in Network: every row it carries stands at a shared node's home. */
export function placingDrag(startParents: readonly string[]): boolean {
  return startParents.length > 0 && startParents.every((parent) => atSharedHome(parent))
}

/**
 * The rows a drag or Move to… takes: a selection that holds a node's home row
 * takes the home rows alone, since each node's rows go with it.
 */
export function homeRowsAlone<R extends { parentBlockId: string | null }>(rows: readonly R[]): readonly R[] {
  const homes = rows.filter((row) => atSharedHome(row.parentBlockId))
  return homes.length > 0 ? homes : rows
}

/** How many nodes Move to… on a selection takes, whose rows stand under each `parentId`: its home rows alone when it holds any. */
export function moveToCount(rows: ReadonlyArray<{ parentId: string | null }>): number {
  return homeRowsAlone(rows.map((row) => ({ parentBlockId: row.parentId }))).length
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

/** What a placing did: how many nodes landed, how many the destination held already, and the first refusal. */
interface Placed {
  landed: number
  held: number
  refusal: { error: unknown } | null
}

/**
 * Says what a placing did, in one toast: why a place was refused, else that the
 * destination holds the nodes already, else where they went, with `actions`. It
 * says nothing of places the person watched land (`seen`).
 */
export async function tellPlaced(destination: string, { landed, held, refusal }: Placed, seen: boolean, actions: ToastAction[] = []): Promise<void> {
  if (refusal !== null) showToast(errorWords(refusal.error, PLACE_REFUSED), [], { failed: true })
  else if (landed === 0) showToast(tabDropWords(await placeName(destination), 0, held, true))
  else if (!seen) showToast(tabDropWords(await placeName(destination), landed, held, true), actions)
}

/**
 * Places each node at the end of `destination`, and says what happened
 * (`tellPlaced`), with Show. A page on screen shows the places itself. Returns
 * the first refusal, after the other nodes have had their turn.
 */
export async function placeRowsFromHome(nodes: readonly string[], destination: string, open: (blockId: string) => void): Promise<{ error: unknown } | null> {
  let landed = 0
  let held = 0
  let refusal: { error: unknown } | null = null
  for (const node of nodes) {
    try {
      // Asked before the place is made, as a drag asks, so the toast says it in the window's words.
      if (await wouldCreateCycle([node], destination)) {
        refusal ??= { error: new Error(INSIDE_ITSELF) }
        continue
      }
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
  await tellPlaced(destination, { landed, held, refusal }, pageInSight(destination), [
    {
      label: 'Show',
      run: () => {
        open(destination)
      },
    },
  ])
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
