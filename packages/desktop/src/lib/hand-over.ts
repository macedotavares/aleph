// What the window's editors have typed and not yet sent (backlog #2248). Each
// saves a pause after the last key, and the window can go inside that pause:
// at a quit, as it closes, as another workspace opens in it. The main process
// asks for it first (`electron/main/hand-over.ts`), and `handOver` is the one
// answer: every editor sends what it has waiting, and the promise ends once
// the main process has answered every write.

import { bridgeOrNone } from './bridge-or-none.js'
import { callsLanded } from './calls-in-flight.js'

/** Sends what an editor has waiting now, and its save; null with nothing waiting. */
export type SendWaiting = () => Promise<unknown> | null

const editors = new Set<SendWaiting>()

/** An editor that saves after a pause joins the hand-over (`useHandOver`). Returns what takes it out. */
export function joinHandOver(send: SendWaiting): () => void {
  editors.add(send)
  return () => {
    editors.delete(send)
  }
}

function sendAll(): Array<Promise<unknown>> {
  const sent: Array<Promise<unknown>> = []
  for (const send of [...editors]) {
    try {
      const save = send()
      if (save !== null) sent.push(save)
    } catch (err) {
      // why: one editor's failure keeps no other's text back.
      console.error('[hand-over] an editor could not send its text:', err)
    }
  }
  return sent
}

/**
 * Every waiting edit sent, and its writes answered. It looks again after them:
 * quick capture's row saves into its draft, and the draft is saved then.
 */
export async function handOver(): Promise<void> {
  let sent = sendAll()
  do {
    await Promise.allSettled(sent)
    await callsLanded()
    sent = sendAll()
  } while (sent.length > 0)
}

/** The window answers the main process's question from now on; a no-op with no bridge. */
export function answerHandOver(): void {
  bridgeOrNone()?.answerHandOver?.(handOver)
}
