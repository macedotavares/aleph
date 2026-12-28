// The reading service's calls, as the window makes them
// (docs/plans/n5-remote-nodes.md, step 7): one wrapper a channel, over the
// bridge's method of the same name. Each answers a value the window can show,
// never a thrown error.

import type { RemoteCheck, RemoteHead, RemoteReference, RemoteResolved, RemoteUnder, RemoteView } from '@aleph/shared'

export const remoteState = (): Promise<RemoteView> => window.aleph.remoteState()
export const remoteResolve = (text: string): Promise<RemoteResolved> => window.aleph.remoteResolve(text)
export const remoteHead = (reference: RemoteReference): Promise<RemoteHead> => window.aleph.remoteHead(reference)
export const remoteCheck = (reference: RemoteReference): Promise<RemoteCheck> => window.aleph.remoteCheck(reference)
export const remoteUnder = (reference: RemoteReference, parentId: string, from: number): Promise<RemoteUnder> =>
  window.aleph.remoteUnder(reference, parentId, from)
export const remoteAllow = (domain: string, yes: boolean): Promise<RemoteView> => window.aleph.remoteAllow(domain, yes)
export const onRemoteChanged = (callback: (reference: RemoteReference) => void): (() => void) => window.aleph.onRemoteChanged(callback)
