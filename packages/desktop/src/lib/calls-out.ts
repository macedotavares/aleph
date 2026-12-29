// The calls to the main process that are out (`lib/ipc.ts`): how many wait for
// their answers, and the last change set any answer named.

import { toastSharedLock } from './shared-lock.js'

// What a call's writes changed reaches the window as change sets (EA6,
// docs/plans/ea6-every-write-says-what-it-changed.md), and each answer says
// the last one sent while its call ran. An edit's bump lands every change set
// up to the last answer heard (`DataVersion`), so its own writes land in its
// commit, whichever of the answer and the change set came first.
let upToAnswered = 0

/** The last change set any answer heard so far named: an edit lands every change set up to it. */
export function answeredUpTo(): number {
  return upToAnswered
}

export function noteAnswer(upTo: number | null | undefined): void {
  if (typeof upTo === 'number' && upTo > upToAnswered) upToAnswered = upTo
}

// Calls sent and not yet answered: the window's check of what it shows
// (`lib/shown-check.ts`) reads only once none are.
let inFlight = 0

/** How many calls are waiting for their answers. */
export function callsInFlight(): number {
  return inFlight
}

/** `call`, counted until its answer. A change a shared node refused says why, whoever asked for it (backlog #2195). */
export function answered<T>(call: Promise<T>): Promise<T> {
  inFlight++
  call.catch(toastSharedLock)
  return call.finally(() => {
    inFlight--
  })
}
