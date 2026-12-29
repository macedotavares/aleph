// What Network says of a node, on the line over its row (docs/plans/network.md,
// rules 21 and 23; backlog #2190): whose it is and when. What
// the person may do in it is the row's own chip's to say, as anywhere else in
// the outline.

import { useEffect, useRef } from 'react'
import { now, type SharedNodeDetails } from '@aleph/shared'
import { useCollapsed } from '../contexts/CollapseContext.js'
import type { Followed } from '../hooks/useFollowing.js'
import { useRemoteHead } from '../hooks/useRemoteNode.js'
import type { FollowedNode } from '../lib/following-view.js'
import { FOLLOWING_WORDS, ownerName, personName, releasedAgo } from '../lib/network-words.js'

/** A person's name, which leads what follows it. */
const Whose = ({ name }: { name: string }) => <span className="network-whose">{name}</span>

/** In With me: whose the node is, and when they released what you have, where you read it by its link. */
export function WithMeAbout({ node }: { node: SharedNodeDetails }) {
  return (
    <>
      <Whose name={ownerName(node)} />
      {node.released !== undefined && <span>{releasedAgo(node.released.at, now())}</span>}
    </>
  )
}

/** In Public: whether it is new to you, whose it is unless its group says so, and when it was released. Opening the row where it stands reads it. */
export function PublicAbout({ row, placement, named, read }: { row: FollowedNode; placement: string; named: boolean; read: Followed['read'] }) {
  const { node, person } = row
  // Asks for the node, whose name the list sorts by.
  useRemoteHead(node.reference)
  const collapsed = useCollapsed(placement)
  const was = useRef(collapsed)
  useEffect(() => {
    if (was.current && !collapsed) read([node])
    was.current = collapsed
  }, [collapsed, node, read])
  const mark = node.gone === true ? null : node.mark
  return (
    <>
      {mark !== null && <span className="network-mark">{mark === 'new' ? 'New' : 'Updated'}</span>}
      {named && <Whose name={personName(person)} />}
      <span>{node.gone === true ? FOLLOWING_WORDS.gone : releasedAgo(Date.parse(node.at), now())}</span>
    </>
  )
}
