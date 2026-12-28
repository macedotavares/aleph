import { useSyncExternalStore } from 'react'
import type { IdentityView } from '@aleph/shared'
import {
  approveDevice,
  askToJoin,
  cancelAsking,
  confirmSheet,
  createIdentity,
  forgetIdentityKey,
  identityAvailable,
  identitySheetWords,
  identityView,
  recoverIdentity,
  refreshIdentity,
  rejoinIdentity,
  removeDevice,
  sheetChallenge,
  subscribeIdentity,
  unlockIdentity,
} from '../services/identity-service.js'

// The identity service's view in a component (docs/plans/n1-identity.md, 4.5
// and 4.6): kept current in every window, `{ available: false }` where the
// channel has no identity.

/**
 * The identity service's calls, as the Identity page and its dialogs make
 * them: a component reaches the service through this hook module. Each
 * answers a result with a reason, and asks for the view after.
 */
export const identityCalls = {
  refresh: refreshIdentity,
  unlock: unlockIdentity,
  create: createIdentity,
  sheet: identitySheetWords,
  challenge: sheetChallenge,
  confirmSheet,
  recover: recoverIdentity,
  ask: askToJoin,
  cancelAsk: cancelAsking,
  approve: approveDevice,
  remove: removeDevice,
  rejoin: rejoinIdentity,
  forgetKey: forgetIdentityKey,
}

/** Whether identity, and with it sharing, is on in this run: fixed from the window's start, read with no call. */
export { identityAvailable }

/** The identity view, kept current. Reading it asks the main process for it, the first time. */
export function useIdentity(): IdentityView {
  return useSyncExternalStore(subscribeIdentity, identityView)
}
