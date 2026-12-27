// What a reference to another person's node adds to its pill's toolbar and
// menu (docs/plans/n5-remote-nodes.md, 4.6): Check for changes, which reads
// the node afresh and says in a toast what it found, and Update name, which
// writes the node's current name into the file as one undo step of the row,
// offered only while the file's name differs from it (D32). Show node and
// Hide node are the row's portal, which the surface hands in.
import { useCallback } from 'react'
import type { RefObject } from 'react'
import { CHECK_AGAIN_MS, parseReferenceAddress, parseRemoteRowId, remoteRowId, withReferenceName, type RemoteHead, type RemoteReference } from '@aleph/shared'
import { now } from '@aleph/shared/clock'
import { useDataVersion } from '../contexts/DataVersion.js'
import { serializeEditorDOM, setEditorContent } from '../lib/editor-dom.js'
import { headOf, putHead } from '../lib/remote-nodes.js'
import { CHECKED, stateLine } from '../lib/remote-words.js'
import { showToast } from '../lib/toast.js'
import { flushTextEdit } from '../services/history/index.js'
import { localDataService } from '../services/local-data-service.js'
import { publishedDataService } from '../services/published-data-service.js'
import { useReadingOn, useRemoteHead } from './useRemoteNode.js'

/** How long a check waits for its read: N4's client gives a request 15 seconds, and a second more covers the reply. */
const CHECK_WAIT_MS = 16_000
/** How often a check asks the main process whether its read has finished. Each ask reads the cache alone. */
const CHECK_POLL_MS = 250

/** When Check for changes was last pressed for each node, so a second press inside `CHECK_AGAIN_MS` reads nothing. */
const pressedAt = new Map<string, number>()

/** A head as a check judges a change: the time of the read alone is no change, as the main process judges it. */
const shownOf = (head: RemoteHead): string => JSON.stringify({ ...head, readAt: null })

/**
 * The reference a web link to `url` draws as, read from the window's store at
 * the moment of a gesture: null with reading off, for any other address, and
 * for a reference whose instance has no yes, which draws as the web link it is.
 */
export function shownReference(url: string): RemoteReference | null {
  if (!publishedDataService.remoteView().on) return null
  const reference = parseReferenceAddress(url)
  return reference === null || headOf(reference)?.state === 'not-allowed' ? null : reference
}

const pause = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms)
  })

/**
 * Check for changes: reads the node afresh and says in a toast what it found.
 * The main process starts the read and answers the copy it holds at once, so
 * the check asks again, from the cache alone, until the read has landed (its
 * time or its state moved) or the read's time is up. A second press inside
 * `CHECK_AGAIN_MS` of the last read or press reads nothing and says so.
 */
async function checkForChanges(reference: RemoteReference): Promise<void> {
  const key = remoteRowId(reference)
  const start = now()
  const before = headOf(reference)
  const last = Math.max(before?.readAt ?? -Infinity, pressedAt.get(key) ?? -Infinity)
  if (start - last < CHECK_AGAIN_MS) {
    showToast(CHECKED.again)
    return
  }
  pressedAt.set(key, start)
  let head: RemoteHead
  try {
    head = await publishedDataService.remoteHead(reference, true)
    // An instance left alone after a failure is asked nothing, so nothing will land: its line says so at once.
    const first = head
    while (head.state !== 'unreachable' && head.readAt === first.readAt && head.state === first.state && now() - start < CHECK_WAIT_MS) {
      await pause(CHECK_POLL_MS)
      head = await publishedDataService.remoteHead(reference)
    }
  } catch {
    // why: a window with no reading bridge, or a closed workspace, has nothing to check.
    return
  }
  putHead(head)
  const line = stateLine(head, now())
  if (line !== null) showToast(line, [], { failed: true })
  else if (before !== null && shownOf(before) !== shownOf(head)) showToast(CHECKED.changed(head, now()))
  else if (head.readAt !== null) showToast(CHECKED.same(before?.readAt ?? head.readAt, now()))
}

/** A reference's own entries, as the toolbar and the menu offer them. */
export interface RemoteLink {
  reference: RemoteReference
  /** The row id the node shows under, in the portal a link to a node opens. */
  rowId: string
  /** The node's current name while the name in the file differs from it, else null (D32). */
  newName: string | null
  /** Check for changes. */
  check: () => void
  /** Update name: the node's current name written as each link's name to it in the row, one undo step. */
  updateName: () => Promise<void>
}

/**
 * The reference a web link to `url` is, with its entries, while reading is on
 * and its instance has a yes; null for any other link, which keeps a web
 * link's entries. `pill` is the pill pressed, whose own label is the name the
 * file holds.
 */
export function useRemoteLink(divRef: RefObject<HTMLElement | null>, blockId: string, url: string | null, pill: HTMLElement | null): RemoteLink | null {
  const { bump } = useDataVersion()
  const reading = useReadingOn()
  const reference = url === null ? null : parseReferenceAddress(url)
  const head = useRemoteHead(reference)
  const name = head?.name ?? null
  // The reference is a new object at each render, so the callback holds its row id.
  const key = reference === null ? null : remoteRowId(reference)
  const updateName = useCallback(async () => {
    const editor = divRef.current
    const held = key === null ? null : parseRemoteRowId(key)
    if (editor === null || held === null || name === null || name === '') return
    const before = serializeEditorDOM(editor)
    const next = withReferenceName(before, held, name)
    if (next === before) return
    // Typing still being coalesced is its own undo step, as Edit link's.
    flushTextEdit()
    setEditorContent(editor, next)
    await localDataService.updateBlock(blockId, next, null)
    bump()
  }, [divRef, blockId, bump, key, name])
  if (!reading || reference === null || key === null || head?.state === 'not-allowed') return null
  const label = pill?.querySelector('.web-link-label')?.textContent ?? null
  return {
    reference,
    rowId: key,
    newName: name !== null && name !== '' && label !== null && name !== label ? name : null,
    check: () => void checkForChanges(reference),
    updateName,
  }
}
