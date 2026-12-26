// Open the publishing flow on a node from anywhere in the window
// (docs/plans/n4-publish.md, step 11): the menu's entries, the row's mark and a
// toast's action. The flow's host listens, as App listens to `openSettingsAt`.

const PUBLISH_OPEN_EVENT = 'aleph:open-publish'

export interface PublishOpen {
  blockId: string
  /** Where the flow opens: on the node's dialog, or on the Unpublish question. */
  at?: 'unpublish'
}

export function openPublish(blockId: string, at?: 'unpublish'): void {
  window.dispatchEvent(new CustomEvent<PublishOpen>(PUBLISH_OPEN_EVENT, { detail: at === undefined ? { blockId } : { blockId, at } }))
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
