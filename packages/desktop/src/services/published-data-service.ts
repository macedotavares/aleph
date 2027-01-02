import { addressOf, DEFAULT_INSTANCE, type OperatorOrder, type PublishedView, type RemoteReference, type RemoteView, type ResignChoice } from '@aleph/shared'
import { onWorkspaceSettingsChanged, openUrl } from '../lib/ipc.js'
import * as ipc from '../lib/published-ipc.js'
import * as remoteIpc from '../lib/remote-ipc.js'
import { setDisplayName } from './identity-service.js'

// The publishing service in the window (docs/plans/n4-publish.md, 4.1 and
// step 11): the view of what this person has published, kept as
// `identity-service.ts` keeps the identity's, and one method a channel of
// section 4.11. It is the window's one door to the published layer. The main
// process owns the view, and the window takes its word at the first read, at
// every `published:changed` and after each call that changes it. Until the
// first answer publishing is off, so no publishing entry shows for a frame it
// may not keep.

let view: PublishedView = {
  on: false,
  defaultInstance: DEFAULT_INSTANCE,
  accounts: [],
  name: null,
  changed: [],
  takenDown: [],
  left: 0,
  progress: null,
  operates: [],
}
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

// Other people's published nodes (docs/plans/n5-remote-nodes.md, step 8): the
// reading side of the same layer. The view says whether reading is on and
// which instances have a yes, and is kept as the published view is: off until
// the main process's first answer, read again when the workspace's settings
// change (where the yes list lives) and after a yes or a no. Each
// `remote:changed` is passed to whoever listens, which reads that node again.

const READING_OFF: RemoteView = { on: false, instances: {} }
let remote: RemoteView = READING_OFF
const remoteListeners = new Set<() => void>()
const changedListeners = new Set<(reference: RemoteReference) => void>()

function takeRemote(next: RemoteView): RemoteView {
  if (JSON.stringify(next) !== JSON.stringify(remote)) {
    remote = next
    for (const listener of remoteListeners) listener()
  }
  return remote
}

/** Asks the main process whether reading is on and for the instances' yes list, and keeps the answer. A failed ask leaves the view as it was. */
async function refreshRemote(): Promise<RemoteView> {
  try {
    return takeRemote(await remoteIpc.remoteState())
  } catch {
    // why: a window with no reading bridge (a component test's) keeps reading off.
    return remote
  }
}

let remoteStarted = false
function startRemote(): void {
  if (remoteStarted) return
  remoteStarted = true
  void refreshRemote()
  onWorkspaceSettingsChanged(() => {
    void refreshRemote()
  })
  heard(() =>
    remoteIpc.onRemoteChanged((reference) => {
      for (const listener of changedListeners) listener(reference)
    }),
  )
}

/** Hears every change of the reading view, and starts following the main process on the first listener. */
function subscribeRemote(listener: () => void): () => void {
  startRemote()
  remoteListeners.add(listener)
  return () => remoteListeners.delete(listener)
}

/** The reading view now: off until the main process first answers. */
const remoteView = (): RemoteView => remote

/** Hears each node whose kept copy or state changed in the main process. */
function onRemoteChanged(listener: (reference: RemoteReference) => void): () => void {
  startRemote()
  changedListeners.add(listener)
  return () => changedListeners.delete(listener)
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
  /** `quiet` sends the changes without announcing them to the people who follow the author. */
  send: (id: string, quiet = false) => thenRefresh(ipc.publishedSend(id, quiet)),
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
  /** Reading other people's nodes (step 8 of N5): whether reading is on, and each instance's yes, as last heard. */
  remoteView,
  subscribeRemote,
  resolveRemote: (text: string) => remoteIpc.remoteResolve(text),
  remoteHead: (reference: RemoteReference) => remoteIpc.remoteHead(reference),
  /** "Check for changes": one read of the node, waited for, and what it changed. */
  checkRemote: (reference: RemoteReference) => remoteIpc.remoteCheck(reference),
  remoteUnder: (reference: RemoteReference, parentId: string, from: number) => remoteIpc.remoteUnder(reference, parentId, from),
  /** A yes or a no for an instance. The answer is the view as it stands after it. */
  allowInstance: async (domain: string, yes: boolean) => takeRemote(await remoteIpc.remoteAllow(domain, yes)),
  onRemoteChanged,
}
