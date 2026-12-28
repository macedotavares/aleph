// Open the publishing flow on a node from anywhere in the window
// (docs/plans/n4-publish.md, step 11): the menu's entries, the row's mark and a
// toast's action. The flow's host listens, as App listens to `openSettingsAt`.

const PUBLISH_OPEN_EVENT = 'aleph:open-publish'

export interface PublishOpen {
  blockId: string
  /** Where the flow opens: on the node's dialog, on the Unpublish question, or on the Share window, whose first use takes the same set-up. */
  at?: 'unpublish' | 'share'
  /** The instance the node is published on, its row's `published` fact, when the opener knows it. */
  domain?: string
}

export function openPublish(blockId: string, at?: 'unpublish' | 'share', domain?: string): void {
  const detail: PublishOpen = { blockId, ...(at === undefined ? {} : { at }), ...(domain === undefined ? {} : { domain }) }
  window.dispatchEvent(new CustomEvent<PublishOpen>(PUBLISH_OPEN_EVENT, { detail }))
}

/** Hears each ask to publish. Answers the way to stop hearing. */
export function onPublishOpen(listener: (open: PublishOpen) => void): () => void {
  const heard = (event: Event): void => {
    listener((event as CustomEvent<PublishOpen>).detail)
  }
  window.addEventListener(PUBLISH_OPEN_EVENT, heard)
  return () => {
    window.removeEventListener(PUBLISH_OPEN_EVENT, heard)
  }
}
