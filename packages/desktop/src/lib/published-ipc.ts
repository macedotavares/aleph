// The publishing service's calls, as the window makes them
// (docs/plans/n4-publish.md, 4.11): one wrapper a channel, over the bridge's
// method of the same name. The answers are results with a reason, never
// thrown errors, so a caller reads `ok` and goes on.

import { bridgeOrNone } from './bridge-or-none.js'
import type {
  InstanceLook,
  OperatorAnswer,
  OperatorOrder,
  PublishAccount,
  PublishedList,
  PublishedView,
  PublishingResult,
  PublishPlan,
  ResignChoice,
  ResignOutcome,
  ResignPlan,
  UnpublishPlan,
} from '@aleph/shared'

/** Whether this run offers publishing, as the main process handed it to the window at its start: asks nothing. False outside Electron. */
export const publishingOfferedHere = (): boolean => bridgeOrNone()?.publishing === true

export const publishedState = (): Promise<PublishedView> => window.aleph.publishedState()
export const publishedLook = (address: string): Promise<PublishingResult<InstanceLook>> => window.aleph.publishedLook(address)
export const publishedClaim = (domain: string, handle: string): Promise<PublishingResult<PublishAccount>> => window.aleph.publishedClaim(domain, handle)
export const publishedOperatorClaim = (address: string, code: string): Promise<PublishingResult<{ domain: string }>> =>
  window.aleph.publishedOperatorClaim(address, code)
export const publishedOperatorOrder = (domain: string, order: OperatorOrder): Promise<PublishingResult<OperatorAnswer>> =>
  window.aleph.publishedOperatorOrder(domain, order)
export const publishedPlan = (id: string): Promise<PublishingResult<PublishPlan>> => window.aleph.publishedPlan(id)
export const publishedSend = (id: string): Promise<PublishingResult<{ address: string; sent: number; removed: number }>> => window.aleph.publishedSend(id)
export const publishedUnpublishPlan = (id: string): Promise<PublishingResult<UnpublishPlan>> => window.aleph.publishedUnpublishPlan(id)
export const publishedUnpublish = (id: string): Promise<PublishingResult<{ removed: number }>> => window.aleph.publishedUnpublish(id)
export const publishedKeep = (id: string): Promise<PublishingResult> => window.aleph.publishedKeep(id)
export const publishedCancel = (): Promise<PublishingResult> => window.aleph.publishedCancel()
export const publishedList = (offset: number, limit: number): Promise<PublishedList | PublishingResult<never>> => window.aleph.publishedList(offset, limit)
export const publishedResignPlan = (device: string): Promise<PublishingResult<ResignPlan>> => window.aleph.publishedResignPlan(device)
export const publishedResign = (device: string, choice: ResignChoice, anyway: boolean): Promise<PublishingResult<ResignOutcome>> =>
  window.aleph.publishedResign(device, choice, anyway)
export const onPublishedChanged = (callback: () => void): (() => void) => window.aleph.onPublishedChanged(callback)
export const onPublishedLeft = (callback: (left: { root: string; title: string }) => void): (() => void) => window.aleph.onPublishedLeft(callback)
