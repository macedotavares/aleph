import type { IdentityResult, IdentityView } from '@aleph/shared'
import * as ipc from '../lib/identity-ipc.js'

// The identity service in the window (docs/plans/n1-identity.md, 4.5): the
// view the Identity page shows. The main process owns the identity. The
// window takes its word at the first read, at every `identity:changed` and
// after each call it makes. Until the first answer the view is
// `{ available: false }`.
//
// Whether identity is on at all is fixed for the run, and the window knows it
// from its start with no call (`identityAvailable`, from the window's
// arguments): Share…, the palette's sharing actions and the rail's Identity
// and Sharing entries read that alone. The view is read only once something
// that shows it is drawn (the Identity page, the Share and Join windows), so
// a window opens with no call for it (the budget's "open, index built"), and
// never where identity is off.
//
// The view can hold the five words of this computer's own request, which the
// page shows. Nothing else secret is kept here: the sheet's words, a
// passphrase and an approval's words travel through a call and its result,
// and are held by the dialog that asked for them alone.

let view: IdentityView = { available: false }
const listeners = new Set<() => void>()

function take(next: IdentityView): void {
  if (JSON.stringify(next) === JSON.stringify(view)) return
  view = next
  for (const listener of listeners) listener()
}

/** Asks the main process for the view, and keeps it. A failed ask leaves the view as it was. */
export async function refreshIdentity(): Promise<IdentityView> {
  try {
    take(await ipc.identityState())
  } catch {
    // why: the next change event or call asks again, and the view stays as it was meanwhile.
  }
  return view
}

/** Whether identity is on in this run, known from the window's start: the view is read only where it is. */
export const identityAvailable = (): boolean => ipc.identityOnHere()

let started = false
function start(): void {
  if (started || !identityAvailable()) return
  started = true
  void refreshIdentity()
  try {
    ipc.onIdentityChanged(() => {
      void refreshIdentity()
    })
  } catch {
    // why: a window with no identity bridge (a component test's) hears no change, and its view stays off.
  }
}

/** Hears every change of the view, and starts following the main process on the first listener where identity is on. */
export function subscribeIdentity(listener: () => void): () => void {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The view now. */
export const identityView = (): IdentityView => view

/** Makes a call and then asks for the view, since most calls change it. The result goes back as it came. */
async function thenRefresh<T extends IdentityResult>(call: Promise<T>): Promise<T> {
  const result = await call
  await refreshIdentity()
  return result
}

export const unlockIdentity = (passphrase: string): Promise<IdentityResult> => thenRefresh(ipc.identityUnlock(passphrase))
/** Makes the identity here. The result holds the sheet's 24 words once; the caller shows them and keeps nothing. */
export const createIdentity = (passphrase: string | null): Promise<IdentityResult<{ words: string[] }>> => thenRefresh(ipc.identityCreate(passphrase))
export const identitySheetWords = (): Promise<IdentityResult<{ words: string[] }>> => ipc.identitySheet()
export const sheetChallenge = (): Promise<IdentityResult<{ ask: number[] }>> => ipc.identityChallenge()
export const confirmSheet = (answers: string[]): Promise<IdentityResult> => thenRefresh(ipc.identityConfirmSheet(answers))
export const recoverIdentity = (text: string, passphrase: string | null, other: boolean): Promise<IdentityResult> =>
  thenRefresh(ipc.identityRecover(text, passphrase, other))
export const askToJoin = (): Promise<IdentityResult> => thenRefresh(ipc.identityAsk())
export const cancelAsking = (): Promise<IdentityResult> => thenRefresh(ipc.identityCancelAsk())
/** Approves the computer that shows `words`, its request's word first. The result names the computer. */
export const approveDevice = (words: string[]): Promise<IdentityResult<{ name: string }>> => thenRefresh(ipc.identityApprove(words))
export const removeDevice = (device: string): Promise<IdentityResult> => thenRefresh(ipc.identityRemove(device))
/** A removed computer that holds the key gives itself a new device key, vouched for by that key. */
export const rejoinIdentity = (): Promise<IdentityResult> => thenRefresh(ipc.identityRejoin())
/** A removed computer that holds the key deletes its copy of it. */
export const forgetIdentityKey = (): Promise<IdentityResult> => thenRefresh(ipc.identityForgetKey())
/** Signs a new card of the display name (docs/plans/n4-publish.md, section 4.8), or one with no name for null. A name N2's rules refuse answers `bad-name`. */
export const setDisplayName = (name: string | null): Promise<IdentityResult> => thenRefresh(ipc.identitySetName(name))
