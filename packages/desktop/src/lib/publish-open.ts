// Open the set-up that stands before sharing on a node, from anywhere in the
// window (docs/plans/n4-publish.md, step 11): Share…, the row's mark, Settings
// and a toast's action. Its host, `PublishHost`, listens, as App listens to
// `openSettingsAt`, and ends in the Share window or in the question that takes
// a public node down.

const PUBLISH_OPEN_EVENT = 'aleph:open-publish'

export interface PublishOpen {
  blockId: string
  /** Where the flow ends: on the Share window, or on the question before the node stops being public. */
  at: 'share' | 'take-down'
  /** The instance the node is public on, its row's `published` fact, when the opener knows it. */
  domain?: string
  /** The instance said it holds no handle of this person's, whatever this computer remembers: it is asked again. */
  askHandle?: boolean
}

export function openPublish(blockId: string, at: PublishOpen['at'], more: Pick<PublishOpen, 'domain' | 'askHandle'> = {}): void {
  const detail: PublishOpen = { blockId, at, ...more }
  window.dispatchEvent(new CustomEvent<PublishOpen>(PUBLISH_OPEN_EVENT, { detail }))
}

/** Hears each ask. Answers the way to stop hearing. */
export function onPublishOpen(listener: (open: PublishOpen) => void): () => void {
  const heard = (event: Event): void => {
    listener((event as CustomEvent<PublishOpen>).detail)
  }
  window.addEventListener(PUBLISH_OPEN_EVENT, heard)
  return () => {
    window.removeEventListener(PUBLISH_OPEN_EVENT, heard)
  }
}
