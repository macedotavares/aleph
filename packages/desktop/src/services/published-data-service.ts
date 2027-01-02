import { addressOf, DEFAULT_INSTANCE, type OperatorOrder, type PublishedView, type ResignChoice } from '@aleph/shared'
import { openUrl } from '../lib/ipc.js'
import * as ipc from '../lib/published-ipc.js'
import { setDisplayName } from './identity-service.js'

// The publishing service in the window (docs/plans/n4-publish.md, 4.1 and
// step 11): the view of what this person has published, kept as
// `identity-service.ts` keeps the identity's, and one method a channel of
// section 4.11. It is the window's one door to the published layer. The main
// process owns the view, and the window takes its word at the first read, at
// every `published:changed` and after each call that changes it. Until the
// first answer publishing is off, so no publishing entry shows for a frame it
// may not keep.

let view: PublishedView = { on: false, defaultInstance: DEFAULT_INSTANCE, accounts: [], name: null, changed: [], left: 0, progress: null, operates: [] }
const listeners = new Set<() => void>()

function take(next: PublishedView): void {
  if (JSON.stringify(next) === JSON.stringify(view)) return
  view = next
  for (const listener of listeners) listener()
}

/** Asks the main process for the view, and keeps it. A failed ask leaves the view as it was. */
export async function refreshPublished(): Promise<PublishedView> {
  try {
    take(await ipc.publishedState())
  } catch {
    // why: the next change event or call asks again, and the view stays as it was meanwhile.
  }
  return view
}

let started = false
function start(): void {
  if (started) return
  started = true
  void refreshPublished()
  try {
    ipc.onPublishedChanged(() => {
      void refreshPublished()
    })
  } catch {
    // why: a window with no publishing bridge (a component test's) hears no change, and publishing stays off.
  }
}

/** Hears every change of the view, and starts following the main process on the first listener. */
export function subscribePublished(listener: () => void): () => void {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Whether this run offers publishing: every Publish… entry asks this, known from the window's start. It is apart
 * from the view's `on`, which follows identity and which the Share window's set-up reads too.
 */
export const publishingAvailable = (): boolean => ipc.publishingOfferedHere()

/** The view now. */
export const publishedView = (): PublishedView => view

/**
 * The address readers open for node `id`, published on `domain`, with the
 * handle this person holds there: the one the view keeps, else the one the
 * instance answers. Null when it holds no handle of theirs, or doesn't answer.
 */
async function publicLink(id: string, domain: string): Promise<string | null> {
  let handle = view.accounts.find((account) => account.domain === domain)?.handle
  if (handle === undefined) {
    const seen = await ipc.publishedLook(domain)
    if (!seen.ok || seen.value.held === null) return null
    handle = seen.value.held
  }
  return addressOf(domain, handle, id)
}

/** Makes a call and then asks for the view. The answer goes back as it came. */
async function thenRefresh<T>(call: Promise<T>): Promise<T> {
  const answer = await call
  await refreshPublished()
  return answer
}

/** `subscribe`'s way to stop, or one that does nothing in a window with no publishing bridge (a component test's). */
function heard(subscribe: () => () => void): () => void {
  try {
    return subscribe()
  } catch {
    // why: with no bridge there is nothing to hear.
    return () => {}
  }
}

export const publishedDataService = {
  state: refreshPublished,
  look: (address: string) => ipc.publishedLook(address),
  claim: (domain: string, handle: string) => thenRefresh(ipc.publishedClaim(domain, handle)),
  /** Claims the instance at a typed address, which this person looks after from then on. */
  claimInstance: (address: string, code: string) => thenRefresh(ipc.publishedOperatorClaim(address, code)),
  /** One order to an instance this person looks after. */
  order: (domain: string, order: OperatorOrder) => ipc.publishedOperatorOrder(domain, order),
  plan: (id: string) => ipc.publishedPlan(id),
  send: (id: string) => thenRefresh(ipc.publishedSend(id)),
  unpublishPlan: (id: string) => ipc.publishedUnpublishPlan(id),
  unpublish: (id: string) => thenRefresh(ipc.publishedUnpublish(id)),
  keep: (id: string) => thenRefresh(ipc.publishedKeep(id)),
  cancel: () => ipc.publishedCancel(),
  list: (offset: number, limit: number) => ipc.publishedList(offset, limit),
  resignPlan: (device: string) => ipc.publishedResignPlan(device),
  resign: (device: string, choice: ResignChoice, anyway: boolean) => thenRefresh(ipc.publishedResign(device, choice, anyway)),
  /** The display name's card is the identity's (`identity:set-name`), and the published view shows the name. */
  setName: (name: string | null) => thenRefresh(setDisplayName(name)),
  publicLink,
  /** A published node's address, opened in the browser. */
  openInBrowser: (address: string) => openUrl(address),
  /** Hears each `published:changed`, which a list the view doesn't hold reads again at. */
  onChanged: (listener: () => void) => heard(() => ipc.onPublishedChanged(listener)),
  /** Hears a published node that this window's own gesture moved to the Trash. */
  onLeft: (listener: (left: { root: string; title: string }) => void) => heard(() => ipc.onPublishedLeft(listener)),
}
