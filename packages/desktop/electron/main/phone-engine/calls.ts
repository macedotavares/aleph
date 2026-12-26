// The calls the phone's app makes of its engine (M6, docs/plans/m6-phone-peer.md):
// Swift asks `alephEngine.call(name, json)` on the engine's thread, and the
// answer is JSON text. A call that throws reaches Swift as a thrown error with
// the message and the stack.
//
// The session's calls are here (step 7): `open` starts it on a folder, `state`
// says where it stands, `step` does one unit of the work that waits,
// `folderChanged` has the next step look at the folder, and `close` ends it.
// The pages (steps 12 and 13), search (step 18) and captures (step 20) add
// theirs.

import { PHONE_ENGINE_VERSION, newBlockId, type PhoneCall, type PhoneOpen, type PhoneState, type PhoneStep } from '@aleph/shared'
import { loadSerializeData } from '../org-sync/serialize-data.js'
import { buildSnapshot, filterResults, filteredListsOf, searchNodesOf, searchResults, withResults } from '../org-sync/snapshot.js'
import { cardListsOf, cardsNow, withCards } from '../org-sync/snapshot-cards.js'
import { ComputedReads, computedFieldsOf, withComputed } from '../org-sync/snapshot-computed.js'
import { formulaNodesOf, withFormulas, withLists } from '../org-sync/snapshot-formulas.js'
import { inlineNodesOf, inlineValuesNow, withInline } from '../org-sync/snapshot-inline.js'
import { searchMatches } from '../services/global-search.js'
import { fileCapture } from '../services/quick-capture.js'
import { PhoneSession } from './session.js'

/**
 * The engine's pieces the later calls drive, held in the bundle before those
 * calls exist, so that the bundle's size, its files and the Node built-ins it
 * reaches are already the real ones and `bundle.test.ts` holds them to the
 * boundary. A piece leaves this table once a call uses it.
 */
export const REACHABLE = {
  // Steps 12 and 13, a page's nodes and the frame, by the snapshot's own builders.
  loadSerializeData,
  buildSnapshot,
  searchNodesOf,
  searchResults,
  filteredListsOf,
  filterResults,
  withResults,
  formulaNodesOf,
  withFormulas,
  withLists,
  inlineNodesOf,
  inlineValuesNow,
  withInline,
  computedFieldsOf,
  ComputedReads,
  withComputed,
  cardListsOf,
  cardsNow,
  withCards,
  // Step 18, search, and step 20, a capture.
  searchMatches,
  fileCapture,
  newBlockId,
} as const

/** The one session the engine holds: a phone has one workspace open. */
let session: PhoneSession | null = null

/** `open`'s argument, checked: it comes from another language. */
function asOpen(ask: unknown): PhoneOpen {
  const a = (ask ?? {}) as { folder?: unknown; data?: unknown; zone?: unknown; device?: { id?: unknown; name?: unknown } | null }
  const { folder, data, zone, device } = a
  if (typeof folder !== 'string' || typeof data !== 'string' || typeof zone !== 'string' || typeof device?.name !== 'string')
    throw new Error('open takes a folder, a data folder, a zone and the device')
  return { folder, data, zone, device: { id: typeof device.id === 'string' ? device.id : null, name: device.name } }
}

/** Starts the session on a folder and a data folder; one open before it is closed first. */
function open(ask: unknown): PhoneState {
  const how = asOpen(ask)
  close()
  session = new PhoneSession(how, {
    // The first read is one call: its parts reach the phone's log, where the host can read how far it is.
    read: (done, of) => {
      console.log(`[phone] the first read: ${String(done)} of ${String(of)}`)
    },
  })
  return session.state()
}

/** Where the session stands; before it is opened there is no folder, so no base. */
function state(): PhoneState {
  return session?.state() ?? { version: PHONE_ENGINE_VERSION, phase: 'no-base', blocks: 0, heardAt: null, more: false }
}

function step(): PhoneStep {
  if (session === null) throw new Error('the engine has no session open')
  return session.step()
}

function folderChanged(): PhoneState {
  if (session === null) throw new Error('the engine has no session open')
  session.folderChanged()
  return session.state()
}

function close(): null {
  session?.close()
  session = null
  return null
}

const CALLS: Partial<Record<PhoneCall, (ask: unknown) => unknown>> = { open, state, step, folderChanged, close }

/** Answers the call `name` with its argument as JSON text, in JSON text. */
export function call(name: string, json: string): string {
  const answer = Object.hasOwn(CALLS, name) ? CALLS[name as PhoneCall] : undefined
  if (answer === undefined) throw new Error(`the engine has no call "${name}"`)
  const ask: unknown = json === '' ? null : JSON.parse(json)
  return JSON.stringify(answer(ask) ?? null)
}
