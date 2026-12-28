// A node listed in Network or open from it stands under the Shared node, its
// home (docs/plans/network.md, rule 14). Taking it somewhere with Move to… or
// a drag gives it a place there and leaves its home where it is.

import { SHARED_BLOCK_ID } from '@aleph/org'
import { ANCHOR_LABELS, type NewRowPlace } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { formatBlockLabel } from './calendar.js'
import { errorWords } from './error-words.js'
import { keyAt } from './new-row.js'
import { failureWords, PLACE_WORDS } from './network-words.js'
import { shareIpc } from './shared-ipc.js'
import { showToast } from './toast.js'

/** Whether a row is the home row of a shared node, which a move places. */
export const atSharedHome = (parentId: string | null | undefined): boolean => parentId === SHARED_BLOCK_ID

/** Whether a page is on screen, so what lands in it is seen. */
const pageInView = (id: string): boolean =>
  [...document.querySelectorAll(`[data-page-id="${CSS.escape(id)}"]`)].some((page) => page.getClientRects().length > 0)

/** Says where a node landed, unless the person saw it land (`inView`). */
export async function sayPlaced(under: string, inView = pageInView(under)): Promise<void> {
  if (inView) return
  const name = ANCHOR_LABELS[under] ?? formatBlockLabel((await localDataService.getBlock(under)).content)
  showToast(PLACE_WORDS.done(name))
}

/** Gives `node` a place under `under`, at `position`, or else last. */
export async function placeShared(node: string, under: string, position?: string, inView?: boolean): Promise<void> {
  try {
    const answer = await shareIpc.network({ do: 'place', node, under, ...(position === undefined ? {} : { position }) })
    if (answer.ok) await sayPlaced(under, inView)
    else showToast(failureWords(answer.reason), [], { failed: true })
  } catch (err) {
    console.error('a shared node refused a place', err)
    showToast(errorWords(err, 'Aleph couldn’t put that node there.'), [], { failed: true })
  }
}

/** Places the dragged nodes where they were let go: at `at` among the rows of `under`. `inView`: the row shows where the drag let it go. */
export async function placeDropped(nodes: readonly string[], under: string, at: NewRowPlace, inView?: boolean): Promise<void> {
  for (const node of nodes) await placeShared(node, under, await keyAt(under, at), inView)
}
