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
  /** Someone who shares by link asked for a handle after all: the set-up shows whatever they chose before. */
  forHandle?: true
}

const send = (detail: PublishOpen): void => {
  window.dispatchEvent(new CustomEvent<PublishOpen>(PUBLISH_OPEN_EVENT, { detail }))
}

export function openPublish(blockId: string, at?: 'unpublish' | 'share', domain?: string): void {
  const detail: PublishOpen = { blockId, ...(at === undefined ? {} : { at }), ...(domain === undefined ? {} : { domain }) }
  send(detail)
}

/** The Share window's Get a handle…: the set-up on its instance step, and the window again after it. */
export function openHandleSetup(blockId: string): void {
  send({ blockId, at: 'share', forHandle: true })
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
