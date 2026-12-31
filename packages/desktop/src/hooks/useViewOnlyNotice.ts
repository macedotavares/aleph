// The line someone reads when a node's owner makes it view only for them
// while their caret is in it (backlog #2198): the row they type in becomes
// text they can read and copy, so the caret goes, and a toast says who changed
// it. What they wrote and hadn't sent stays with them (`unsentWords`). With the
// caret anywhere else, the line under the node's title says what they may do.

import { useEffect, useRef } from 'react'
import type { SharedEnding } from '@aleph/shared'
import { OPEN, endedToast, viewOnlyNow } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { currentToast, dismissToast, showToast, subscribeToast } from '../lib/toast.js'
import { nodeLeaving } from '../services/ended-nodes.js'
import { sharedTextNode } from '../services/history/shared-text-step.js'
import { windowSharedNodes, type SharedNodesStore } from '../services/shared-nodes.js'

/** Mounted once, by `SharingDialogs`. */
export function useViewOnlyNotice(): void {
  useEffect(() => {
    const store = windowSharedNodes()
    let before = store.roles()
    // Heard from the store, before the rows are drawn again: one that stops taking text loses the caret as it is drawn, and no row hears it go.
    return store.subscribe(() => {
      const [was, now] = [before, store.roles()]
      before = now
      if (was === now) return
      const held = document.activeElement
      const row = held instanceof HTMLElement ? held.dataset['blockId'] : undefined
      const node = row === undefined ? null : sharedTextNode(row)
      if (!(held instanceof HTMLElement) || node === null || was.get(node) !== 'edit' || now.get(node) !== 'view') return
      held.blur()
      const details = store.detailsOf(node)
      if (details !== undefined) showToast(viewOnlyNow(details))
    })
  }, [])
}

/** The nodes this person left from this window, whose ending they asked for, each until it is shared with them again: whether it has left the shared nodes since. */
const leftByChoice = new Map<string, boolean>()

/** This person leaves `node` by their own choice: its ending isn't news to them. With `leaving` false, the leave didn't happen. */
export function leavingByChoice(node: string, leaving = true): void {
  // The window's places on it wait for the leave's answer, which carries the copy they keep.
  nodeLeaving(node, leaving)
  if (leaving) leftByChoice.set(node, false)
  else leftByChoice.delete(node)
}

/** Lets go of each node left by choice that is shared with this person again, so a later ending of it is told. */
function forgetJoinedAgain(store: SharedNodesStore): void {
  for (const [node, gone] of leftByChoice) {
    if (store.detailsOf(node) === undefined) leftByChoice.set(node, true)
    else if (gone) leftByChoice.delete(node)
  }
}

/** What the window does of a node no longer shared with this person, beside saying so. */
export interface EndedPage {
  /** Shows the copy they keep, for the toast's Open. */
  open: (copy: string) => void
  /** The notice reached this window: every place the window keeps on the node, or on a row in it, goes on from there. */
  follow: (ending: SharedEnding) => void
}

/** The notice a toast shows now. */
interface Shown {
  node: string
  id: number
  copy: string | null
  /** Answered, so the toast is on its way out. */
  answered: boolean
}

/** Shows the notices one at a time, each until it is answered (`page.current`). Returns the way to stop. */
function watchEndings(store: SharedNodesStore, page: { readonly current: EndedPage }): () => void {
  // Each notice this window has met, by its node: true once answered here, until the main process drops it.
  const met = new Map<string, boolean>()
  let shown: Shown | null = null
  const answer = (node: string): void => {
    met.set(node, true)
    if (shown?.node === node) shown.answered = true
    void shareIpc.network({ do: 'told', node }).catch(() => {
      // why: a notice the main process couldn't drop is kept, and the next window shows it again.
    })
  }
  const show = ({ node, title, copy }: SharedEnding): void => {
    const actions =
      copy === null
        ? []
        : [
            {
              label: OPEN,
              run: () => {
                page.current.open(copy)
              },
            },
          ]
    const id = showToast(endedToast({ title, copy }), actions, {
      answered: () => {
        answer(node)
      },
    })
    shown = { node, copy, id, answered: false }
  }
  const meet = (notices: readonly SharedEnding[]): void => {
    for (const node of met.keys()) if (!notices.some((ending) => ending.node === node)) met.delete(node)
    for (const ending of notices) {
      if (met.has(ending.node)) continue
      met.set(ending.node, false)
      if (leftByChoice.has(ending.node)) answer(ending.node)
      else page.current.follow(ending)
    }
  }
  // Heard of each change of the notices and of the toast: one that another line took the place of is shown again once that line has left.
  const look = (): void => {
    forgetJoinedAgain(store)
    const notices = store.notices()
    meet(notices)
    const toast = currentToast()
    if (shown !== null && toast?.id === shown.id) {
      if (shown.answered) return
      const { node, copy, id } = shown
      const ending = notices.find((one) => one.node === node)
      // Answered in another window, or its copy has arrived, which gives the toast its Open.
      if (ending === undefined) dismissToast(id)
      else if (ending.copy !== copy) show(ending)
      return
    }
    if (toast !== null) return
    const next = notices.find(({ node }) => met.get(node) === false)
    if (next !== undefined) show(next)
  }
  const stops = [store.subscribe(look), subscribeToast(look)]
  look()
  return () => {
    for (const stop of stops) stop()
    if (shown !== null) dismissToast(shown.id)
  }
}

/**
 * The notice that a node is no longer shared with this person (docs/plans/kept-copy.md, decision 14): its owner took
 * them out, stopped sharing it or deleted it. Every notice the main process holds is shown, those there as the window
 * opens too, one at a time, in a toast that holds until they press Open, a key or anywhere else in the window
 * (`components/ToastLayer.tsx`), since the news may come while they are on another page (backlog #2344). Answered, it
 * is told no more. A node they left from this window is no news to them. Mounted once, by `SharingDialogs`.
 */
export function useEndedNotice(page: EndedPage): void {
  const latest = useRef(page)
  useEffect(() => {
    latest.current = page
  })
  useEffect(() => watchEndings(windowSharedNodes(), latest), [])
}
