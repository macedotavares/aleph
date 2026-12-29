// Under the title of a shared node's page: who shared it and what this person
// may do in it, or who the owner shares it with, whether readers are behind,
// and the node's buttons (docs/plans/network.md). None of it stands beside the
// title, whose text has its line to itself (backlog #2190). On another person's public node, who made it public
// and when, with the way to put it in the outline (rule 23), or why it can't be
// read. Nothing on any other page.

import { useEffect } from 'react'
import { isRemoteRowId, now, parseRemoteRowId, remotePropertyType, type RemoteReference } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useHistoryInView } from '../contexts/HistoryContext.js'
import { useBlock } from '../hooks/useBlock.js'
import { placePublic } from '../hooks/useFollowing.js'
import { useNetwork, useNodesApart } from '../hooks/useNetwork.js'
import { useRemoteHead } from '../hooks/useRemoteNode.js'
import { useSharedRoles } from '../hooks/useSharedNode.js'
import { PLACE_WORDS, SHARED_WITH_EVERYONE, SHARED_WITH_NO_ONE, audienceLine, propertyBy, releasedBy, sharedBy, somePrivate } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { stateLine } from '../lib/remote-words.js'
import '../styles/network.css'
import { PlaceButton } from './PlaceButton.js'
import { SharedNodeActions, ShareButton } from './SharedNodeActions.js'
import { ReleaseWords } from './outline-item/RowWords.js'

/** `under`: the node the page's path runs through last, which names the property the page is of. */
export function SharedPageLine({ blockId, under }: { blockId: string; under: string | undefined }) {
  // A past version is read, and shares nothing.
  const inPast = useHistoryInView()
  const shared = useSharedRoles().has(blockId)
  if (isRemoteRowId(blockId)) {
    const reference = parseRemoteRowId(blockId)
    return reference === null ? <PropertyLine blockId={blockId} node={parseRemoteRowId(under ?? '')} /> : <PublicLine blockId={blockId} reference={reference} />
  }
  if (inPast) return null
  return shared ? <Line blockId={blockId} /> : <EveryoneLine blockId={blockId} />
}

/** On a node of this person's own that everyone can view, and nobody writes in with them. */
function EveryoneLine({ blockId }: { blockId: string }) {
  const domain = useBlock(blockId).block?.published
  return domain === undefined ? null : (
    <div className="shared-page-line">
      <span className="network-about">{SHARED_WITH_EVERYONE}</span>
      <ReleaseWords blockId={blockId} domain={domain} />
      <ShareButton node={blockId} />
    </div>
  )
}

/** On a property that another person's node names: whose it is, and its type. */
function PropertyLine({ blockId, node }: { blockId: string; node: RemoteReference | null }) {
  const head = useRemoteHead(node)
  const type = remotePropertyType(blockId)
  return type === null ? null : (
    <div className="shared-page-line">
      <span className="network-about">{propertyBy(head?.author ?? null, type)}</span>
    </div>
  )
}

/** On another person's node: whose it is, when they released it, and Move to…; under it, why what shows is old, or why nothing does. */
function PublicLine({ blockId, reference }: { blockId: string; reference: RemoteReference }) {
  const head = useRemoteHead(reference)
  const { missing } = useBlock(blockId)
  const { bump } = useDataVersion()
  const released = head?.released
  const readable = head !== null && head.row !== null
  // The page opened before the node could be read, and now it can.
  useEffect(() => {
    if (missing && readable) bump([`block:${blockId}`, `children:${blockId}`, `properties:${blockId}`, `tags:${blockId}`])
  }, [missing, readable, blockId, bump])
  // A release whose page opened is read: Following marks it New or Updated no longer.
  const { author, id } = reference
  useEffect(() => {
    if (released !== undefined) void shareIpc.network({ do: 'seen', person: author, node: id, at: released })
  }, [released, author, id])
  if (head === null) return null
  const state = stateLine(head, now())
  return (
    <>
      {released !== undefined && (
        <div className="shared-page-line">
          <span className="network-about">{releasedBy(head.author, Date.parse(released), now())}</span>
          <PlaceButton label={PLACE_WORDS.menu} field={PLACE_WORDS.menu} onPick={(under) => void placePublic(reference, head.name ?? '', under)} />
        </div>
      )}
      {state !== null && (
        <p className="remote-note remote-note--state" role="status">
          {state}
        </p>
      )}
    </>
  )
}

function Line({ blockId }: { blockId: string }) {
  const { withMe, byMe, stopped, act } = useNetwork()
  const node = [...withMe, ...byMe, ...stopped].find((held) => held.node === blockId)
  const domain = useBlock(blockId).block?.published
  const apart = useNodesApart(node !== undefined && node.owner !== node.you ? blockId : undefined)
  if (node === undefined) return null
  const about =
    node.owner !== node.you
      ? [sharedBy(node, now()), apart === null ? null : somePrivate(apart)].filter((part) => part !== null).join(' · ')
      : stopped.includes(node)
        ? SHARED_WITH_NO_ONE
        : `Shared: ${audienceLine(node)}`
  return (
    <div className="shared-page-line">
      <span className="network-about">{about}</span>
      {node.owner === node.you && <ReleaseWords blockId={blockId} domain={domain} />}
      <SharedNodeActions node={node} act={act} />
    </div>
  )
}
