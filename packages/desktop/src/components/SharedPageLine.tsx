// Under the title of a shared node's page: who shared it and what this person
// may do in it, or who the owner shares it with, and the node's buttons
// (docs/plans/network.md). Nothing on any other page.

import { useNetwork } from '../hooks/useNetwork.js'
import { useSharedNodeIds } from '../hooks/useSharedNode.js'
import { SHARED_WITH_NO_ONE, audienceLine, sharedBy } from '../lib/network-words.js'
import '../styles/network.css'
import { SharedNodeActions } from './SharedNodeActions.js'

export function SharedPageLine({ blockId }: { blockId: string }) {
  return useSharedNodeIds().has(blockId) ? <Line blockId={blockId} /> : null
}

function Line({ blockId }: { blockId: string }) {
  const { withMe, byMe, stopped, act } = useNetwork()
  const node = [...withMe, ...byMe, ...stopped].find((held) => held.node === blockId)
  if (node === undefined) return null
  const about = node.owner !== node.you ? sharedBy(node) : stopped.includes(node) ? SHARED_WITH_NO_ONE : `Shared: ${audienceLine(node)}`
  return (
    <div className="shared-page-line">
      <span className="network-about">{about}</span>
      <SharedNodeActions node={node} act={act} />
    </div>
  )
}
