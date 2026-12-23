// Windows' copies of a shared node wired back to back, for the multiplayer
// spike's renderer tests (docs/plans/multiplayer-spike.md, step 5). A stand-in
// for the main process keeps the node's document, hands each copy a snapshot
// at its open, and passes every update a copy sends to the others, and back to
// the sender as the relay does, a turn of the event loop later as IPC would.

import { toSharedText, type SharedNodeOpen } from '@aleph/shared'
import { LoroDoc, LoroText } from 'loro-crdt/base64'
import type { SharedBridge } from '../src/lib/shared-ipc.js'

export interface SharedHub {
  /** A bridge for one more window. */
  bridge(): SharedBridge & { sent: Uint8Array[]; releasedIds: string[] }
  /** Wait until every update sent has been heard. */
  settle(): Promise<void>
}

/** The main process's side, its document seeded with `rows` as `shared-document.ts` seeds one. */
export function sharedHub(rows: ReadonlyArray<{ id: string; content: string }>): SharedHub {
  const main = new LoroDoc()
  main.setPeerId(1n)
  main.configTextStyle({ pill: { expand: 'none' } })
  const map = main.getMap('rows')
  for (const row of rows) {
    const shared = toSharedText(row.content)
    if (shared === null) continue
    const text = map.setContainer(row.id, new LoroText())
    text.insert(0, shared.text)
    for (const pill of shared.pills) text.mark({ start: pill.at, end: pill.at + 1 }, 'pill', { id: pill.id, label: pill.label })
  }
  main.commit()
  const ids = (map.keys() as string[]).sort()
  const listeners = new Set<(update: Uint8Array) => void>()
  let inFlight = 0
  const later = (fn: () => void) => {
    inFlight++
    setTimeout(() => {
      inFlight--
      fn()
    }, 0)
  }
  return {
    bridge() {
      const sent: Uint8Array[] = []
      const releasedIds: string[] = []
      return {
        sent,
        releasedIds,
        open: async (): Promise<SharedNodeOpen> => ({ nodeId: 'node', rows: ids, snapshot: main.export({ mode: 'snapshot' }) }),
        send: (update) => {
          sent.push(update)
          main.import(update)
          for (const listener of listeners)
            later(() => {
              listener(update)
            })
        },
        release: (id) => {
          releasedIds.push(id)
        },
        onUpdate: (callback) => {
          listeners.add(callback)
          return () => listeners.delete(callback)
        },
      }
    },
    async settle() {
      // A few turns for the editors' observers to write and send, then until every update has been heard.
      for (let i = 0; i < 3 || (inFlight > 0 && i < 50); i++) await new Promise((r) => setTimeout(r, 0))
    },
  }
}
