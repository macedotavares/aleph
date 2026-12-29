// Copy link (backlog #2186): a node has one link, and the toast says who it
// opens for. A shared or public node's is the `https` link other people open;
// any other's is its `aleph://` link, which is this person's own.

import { blockUrl, isRemoteRowId, parseRemoteRowId, referenceAddress } from '@aleph/shared'
import { failureWords, LINK_COPIED, linkCopied } from '../lib/network-words.js'
import { openPublish } from '../lib/publish-open.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { showToast } from '../lib/toast.js'
import { pageOf } from '../services/public-node-page.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { publishedCalls } from './usePublished.js'
import { insideSharedNode } from './useShareState.js'

async function put(link: string, told: string): Promise<void> {
  await navigator.clipboard.writeText(link)
  showToast(told)
}

/** The link other people open the shared node `id` by, copied: null, or why it wasn't. */
export async function copySharedLink(id: string): Promise<string | null> {
  const answer = await shareIpc.network({ do: 'link', node: id })
  if (!answer.ok || answer.link === undefined) return failureWords(answer.ok ? 'failed' : answer.reason)
  await put(answer.link, linkCopied(windowSharedNodes().detailsOf(id)))
  return null
}

/** The public address of a node on `domain`; with no handle of the person's found for it, publishing's window says why. */
async function copyPublicLink(id: string, domain: string): Promise<void> {
  const address = await publishedCalls.publicLink(id, domain)
  if (address === null) openPublish(id, undefined, domain)
  else await put(address, LINK_COPIED.public)
}

/** A row's or a page's Copy link. `published` is the instance the node is public on. */
export async function copyLink(id: string, published: string | undefined): Promise<void> {
  // A row that is someone's public node copies that node's address, as its page does.
  const page = await pageOf(id)
  if (isRemoteRowId(page)) {
    const theirs = parseRemoteRowId(page)
    if (theirs !== null) await put(referenceAddress(theirs), LINK_COPIED.public)
    return
  }
  const shared = windowSharedNodes().detailsOf(id)
  const mine = shared !== undefined && shared.owner === shared.you
  if (mine && (shared.audience !== 'people' || shared.members.length > 1)) {
    const refused = await copySharedLink(id)
    if (refused !== null) showToast(refused)
  } else if (published !== undefined) await copyPublicLink(id, published)
  // Its owner alone has a shared node's link: in it, the node's own opens for whoever has it.
  else await put(blockUrl(id), (shared !== undefined && !mine) || insideSharedNode(id) ? LINK_COPIED.members : LINK_COPIED.own)
}
