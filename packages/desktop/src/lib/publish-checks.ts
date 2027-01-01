// The checks that stand before the Share window each time it is opened
// (docs/plans/n4-publish.md, 4.7), in their order, as one pure function of
// the two views: an identity, an unlocked key, a computer still approved, a
// checked sheet, an account on the instance, then the window. The order is
// what keeps anything from going public before the sheet is checked
// (D15). `PublishHost` runs a step, and asks again once it ends.

import type { IdentityView, PublishedView } from '@aleph/shared'
import type { PublishOpen } from './publish-open.js'

/** What the flow does next for the node it was opened on. */
export type PublishStep =
  /** Publishing is off in this build: nothing opens. */
  | { step: 'off' }
  /** An identity only Settings › Identity can settle: one the workspace holds already, a request, or a key store that doesn't answer. */
  | { step: 'settings' }
  /** No identity: N1's set-up makes one. */
  | { step: 'set-up' }
  /** The passphrase store holds the key locked. */
  | { step: 'unlock' }
  /** This computer was removed from the identity. */
  | { step: 'removed' }
  /** The recovery sheet isn't checked yet. */
  | { step: 'sheet' }
  /** No account kept on the instance: ask it, and set one up when it holds no handle of this person's. */
  | { step: 'look'; domain: string }
  | { step: 'share' }
  | { step: 'take-down' }

/** The instance a call on the node goes to: the one its mark names, else the first this person uses, else the one Aleph fills in. */
export function targetDomain(view: PublishedView, open: Pick<PublishOpen, 'domain'>): string {
  return open.domain ?? view.accounts[0]?.domain ?? view.defaultInstance
}

/**
 * The next step for `open`. Taking a node down puts nothing public, so it skips the
 * sheet, and its call finds the account itself; it still needs the key.
 */
export function nextStep(identity: IdentityView, view: PublishedView, open: PublishOpen): PublishStep {
  if (!view.on || !identity.available) return { step: 'off' }
  if (identity.status === 'none') {
    // A new identity here would be another person than the workspace's, which only the person can choose.
    const other = identity.folderIdentity !== null || identity.request !== null
    return other || open.at === 'take-down' ? { step: 'settings' } : { step: 'set-up' }
  }
  // Keys this computer can't read, or a key store that doesn't answer.
  if (!('canShare' in identity)) return { step: 'settings' }
  if (identity.keyStore === 'passphrase' && identity.locked) return { step: 'unlock' }
  if (identity.status === 'removed') return { step: 'removed' }
  if (open.at === 'take-down') return { step: 'take-down' }
  if (!identity.canShare) return { step: 'sheet' }
  const domain = targetDomain(view, open)
  return open.askHandle !== true && view.accounts.some((account) => account.domain === domain) ? { step: 'share' } : { step: 'look', domain }
}
