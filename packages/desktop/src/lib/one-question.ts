import { useSyncExternalStore } from 'react'

// A yes-or-no question the app asks one at a time, answered by a dialog
// mounted once: the sort-off question (`lib/sort-off.ts`) and the tag-join
// question (`lib/tag-join.ts`). A question asked while another waits answers
// the waiting one no.

export interface OneQuestion<Q> {
  /** The question waiting for an answer, or null; for the dialog that asks it. */
  useQuestion: () => Q | null
  /** The dialog's answer to the waiting question. */
  answer: (yes: boolean) => void
  /** Asks `question`; true when the answer is yes. */
  ask: (question: Q) => Promise<boolean>
}

export function oneQuestion<Q>(): OneQuestion<Q> {
  let asking: { question: Q; resolve: (yes: boolean) => void } | null = null
  const listeners = new Set<() => void>()
  const changed = () => {
    for (const l of listeners) l()
  }
  const subscribe = (l: () => void) => {
    listeners.add(l)
    return () => listeners.delete(l)
  }
  const current = () => asking?.question ?? null
  return {
    useQuestion: () => useSyncExternalStore(subscribe, current),
    answer: (yes) => {
      const a = asking
      asking = null
      changed()
      a?.resolve(yes)
    },
    ask: (question) => {
      asking?.resolve(false)
      return new Promise((resolve) => {
        asking = { question, resolve }
        changed()
      })
    },
  }
}
