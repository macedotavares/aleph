import { useSyncExternalStore } from 'react'
import type { IdentityView, IncomingRequest } from '@aleph/shared'
import { showToast } from '../lib/toast.js'
import { openSettingsAt } from '../lib/open-settings.js'
import {
  approveDevice,
  askToJoin,
  cancelAsking,
  confirmSheet,
  createIdentity,
  identitySheetWords,
  identityView,
  recoverIdentity,
  refreshIdentity,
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
}

/** The identity view, kept current. */
export function useIdentity(): IdentityView {
  return useSyncExternalStore(subscribeIdentity, identityView)
}

/** A request as the window tells one from another: its device and when it asked. */
const requestKey = (request: IncomingRequest): string => `${request.device}@${request.requestedAt}`

/** Whether a computer is asking to join: the requests a holder shows, none elsewhere. */
function incomingOf(view: IdentityView): readonly IncomingRequest[] {
  return view.available && view.status === 'ready' ? view.requests : []
}

/** The toast on a computer that holds the key (4.6). */
function showRequestToast(request: IncomingRequest): void {
  showToast(`${request.name} asks to join your devices.`, [
    {
      label: 'Review',
      run: () => {
        openSettingsAt('identity', '')
      },
    },
  ])
}

/**
 * Shows a toast for each incoming request this window has not seen, in the window that has focus,
 * the first answer's included: a person who opens Aleph with a computer
 * waiting is told as one who had it open. Returns the stop.
 */
export function followIdentity(): () => void {
  const told = new Set<string>()
  const look = (): void => {
    for (const request of incomingOf(identityView())) {
      const key = requestKey(request)
      if (told.has(key)) continue
      told.add(key)
      // Every open window hears the request; the one in front tells it, so two windows don't both show a toast.
      if (document.hasFocus()) showRequestToast(request)
    }
  }
  const stop = subscribeIdentity(look)
  look()
  return stop
}
