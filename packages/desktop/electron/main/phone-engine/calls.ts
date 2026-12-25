// The calls the phone's app makes of its engine (M6, docs/plans/m6-phone-peer.md):
// Swift asks `alephEngine.call(name, json)` on the engine's thread, and the
// answer is JSON text. A call that throws reaches Swift as a thrown error with
// the message and the stack.
//
// In M6a's step 4 the one call is `state`, which answers that the folder
// holds no base. The session (step 7), the pages (steps 12 and 13), search
// (step 18) and captures (step 20) add theirs here.

import { PHONE_ENGINE_VERSION, newBlockId, type PhoneCall, type PhoneState } from '@aleph/shared'
import { openDatabase, removeIndex } from '../db/index.js'
import { WorkspaceDocument } from '../document/document.js'
import { DocumentFolder } from '../document/folder.js'
import { LOAD_VERSION } from '../org-sync/load-version.js'
import { loadSerializeData } from '../org-sync/serialize-data.js'
import { buildSnapshot, filterResults, filteredListsOf, searchNodesOf, searchResults, withResults } from '../org-sync/snapshot.js'
import { cardListsOf, cardsNow, withCards } from '../org-sync/snapshot-cards.js'
import { ComputedReads, computedFieldsOf, withComputed } from '../org-sync/snapshot-computed.js'
import { formulaNodesOf, withFormulas, withLists } from '../org-sync/snapshot-formulas.js'
import { inlineNodesOf, inlineValuesNow, withInline } from '../org-sync/snapshot-inline.js'
import { searchMatches } from '../services/global-search.js'
import { fileCapture } from '../services/quick-capture.js'

/**
 * The engine's pieces the later calls drive, held in the bundle before those
 * calls exist, so that the bundle's size, its files and the Node built-ins it
 * reaches are already the real ones and `bundle.test.ts` holds them to the
 * boundary. A piece leaves this table once a call uses it.
 */
export const REACHABLE = {
  // Step 7, the session, as `session/devices.ts` drives a computer that doesn't write the files.
  openDatabase,
  removeIndex,
  LOAD_VERSION,
  WorkspaceDocument,
  DocumentFolder,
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

/** Where the session stands before it is opened: no folder, so no base. */
function state(): PhoneState {
  return { version: PHONE_ENGINE_VERSION, phase: 'no-base', blocks: 0, heardAt: null, more: false }
}

const CALLS: Partial<Record<PhoneCall, (ask: unknown) => unknown>> = { state }

/** Answers the call `name` with its argument as JSON text, in JSON text. */
export function call(name: string, json: string): string {
  const answer = Object.hasOwn(CALLS, name) ? CALLS[name as PhoneCall] : undefined
  if (answer === undefined) throw new Error(`the engine has no call "${name}"`)
  const ask: unknown = json === '' ? null : JSON.parse(json)
  return JSON.stringify(answer(ask) ?? null)
}
