// What the two dialogs show before anything changes on the instance
// (docs/plans/n4-publish.md, 4.2 and 4.12): a publish's counts, mentions and
// address, and an unpublish's, with the nodes another published node keeps
// public. Both read the notes and the cache, and send nothing.

import { timeOf } from '@aleph/identity'
import {
  addressOf,
  type LeftState,
  type PublishAccount,
  type PublishingResult,
  type PublishPlan,
  type RootState,
  type TakenDown,
  type UnpublishPlan,
} from '@aleph/shared'
import { markOf } from '../services/published-mark.js'
import { compareInUnits } from './diff.js'
import { mentionChanges } from './mention-changes.js'
import { nodeName } from './node-name.js'
import { readNode } from './plan.js'
import { membersOf, type Sender } from './send.js'
import { readMembers, readReceipts, readReceiptsAt, readRoot, rootsHolding, takedownOf, type Owner } from './store.js'
import { eachInUnits } from './units.js'

/** The mentions and files the dialog names, and how long each label may be. */
const MENTIONS = 3
const LABEL_LENGTH = 24

/** A list of labels as the dialog names it: how many, and the first few, each cut short. */
const named = (labels: readonly string[]): { count: number; labels: string[] } => ({
  count: labels.length,
  labels: labels.slice(0, MENTIONS).map((label) => Array.from(label).slice(0, LABEL_LENGTH).join('')),
})

/** What the call knows of the node that the cache and the notes don't say. */
export interface Known {
  account: PublishAccount | null
  /** Whether the instance answered the reconcile that came before. */
  reachable: boolean
  /** The node's state as the keeper holds it, or null for one that isn't published. */
  kept: RootState | LeftState | null
}

/** The state the dialog opens in: `new` for a node that isn't a published node itself, and with no instance to ask, what the cache last knew. */
function stateOf(published: boolean, differs: boolean, known: Known): PublishPlan['state'] {
  if (!published) return 'new'
  if (known.reachable) return differs ? 'changed' : 'in-step'
  return known.kept === 'changed' ? 'changed' : 'unknown'
}

/** The takedown that covers node `root` on the call's instance, as the window tells it. */
function takenDownHere(on: Sender, owner: Owner, root: string): TakenDown | null {
  const held = takedownOf(on.db, owner, root)
  return held === null ? null : { domain: owner.domain, at: timeOf(held.taken_down_at), reason: held.reason }
}

/** What a publish of node `root` would send, read and compared with what the cache holds of the instance. */
export async function publishPlan(on: Sender, root: string, known: Known): Promise<PublishingResult<PublishPlan>> {
  const { domain } = on.client
  const receipts = await readReceipts(on.db, { domain, author: on.author })
  const isPublished = (id: string): boolean => receipts.get(id)?.withheld === false
  const read = await readNode(on.getCtx, root, { author: on.author, isPublished, publishedAt: on.clock(), touched: on.touched ?? (() => false) })
  if (!read.ok) return { ...read, domain }
  const { bodies, members, mentions, files, apart, heldBack } = read.value
  const owner = { domain, author: on.author }
  const heldElsewhere = (id: string): boolean => rootsHolding(on.db, owner, id).some((other) => other !== root)
  const { send, counts } = await compareInUnits(bodies, receipts, [...readMembers(on.db, root), ...heldBack], heldElsewhere, on.removed ?? (() => false))
  const row = readRoot(on.db, root)
  const ctx = on.getCtx()
  const byMention =
    ctx === null || row === null
      ? { rows: 0, opened: [], closed: [] }
      : await mentionChanges({ ctx, root, author: on.author, members: new Set(members), isPublished }, send, receipts)
  const within = rootsHolding(on.db, owner, root).find((other) => other !== root)
  const { account } = known
  const takenDown = takenDownHere(on, owner, root)
  return {
    ok: true,
    value: {
      root,
      title: nodeName(on.getCtx()?.db, root, bodies[0]?.content ?? ''),
      takenDown,
      state: takenDown !== null ? 'taken-down' : stateOf(row !== null, counts.fresh + counts.changed + counts.resign + counts.gone > 0, known),
      account,
      address: account === null ? null : addressOf(account.domain, account.handle, root),
      nodes: members.length,
      fresh: counts.fresh,
      changed: counts.changed,
      gone: counts.gone,
      byMention: { rows: byMention.rows, opened: named(byMention.opened), closed: named(byMention.closed) },
      mentions: named(mentions),
      files: named(files),
      apart: named(apart),
      within: within === undefined ? null : { root: within, title: readRoot(on.db, within)?.title ?? '' },
      publishedAt: timeOf(row?.publishedAt ?? undefined),
      reachable: known.reachable,
    },
  }
}

/** What an unpublish of node `root` would take down, and what another published node keeps public. */
export async function unpublishPlan(on: Sender, root: string): Promise<PublishingResult<UnpublishPlan>> {
  const { domain } = on.client
  const row = readRoot(on.db, root)
  if (row === null && !(await readReceiptsAt(on.db, { domain, author: on.author }, [root])).has(root)) return { ok: false, reason: 'not-published', domain }
  const kept = readMembers(on.db, root)
  const members = kept.length > 0 ? kept : await membersOf(on, root)
  let keeping = 0
  let keeper: string | undefined
  // A look-up in the cache for each block, so in units.
  await eachInUnits(members, (id) => {
    const other = rootsHolding(on.db, { domain, author: on.author }, id).find((holder) => holder !== root)
    if (other === undefined) return
    keeping += 1
    keeper ??= other
  })
  const ctx = on.getCtx()
  const title = row?.title ?? nodeName(ctx?.db, root, (ctx === null ? null : markOf(ctx.db, root))?.content ?? '')
  return {
    ok: true,
    value: {
      root,
      title,
      nodes: members.length,
      kept: keeping,
      keptBy: keeper === undefined ? null : (readRoot(on.db, keeper)?.title ?? ''),
      takenDownBy: takedownOf(on.db, { domain, author: on.author }, root) === null ? null : domain,
    },
  }
}
