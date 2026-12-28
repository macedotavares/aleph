// What a person can do with a node others are in, wherever it is listed or
// opened (docs/plans/network.md): copy one that is no longer shared, and see
// who is in it. Placing one is Move to… and drag (`lib/place-shared.ts`).

import type { SharedNodeDetails } from '@aleph/shared'
import type { NetworkPage } from '../hooks/useNetwork.js'
import { openShare, showShare } from '../lib/sharing-dialogs.js'
import { showToast } from '../lib/toast.js'
import { Button } from './buttons/Button.js'
import { PlaceButton } from './PlaceButton.js'

/** Puts a copy of a node that is no longer shared in the outline, which is the person's own. */
function CopyNode({ node, act }: { node: SharedNodeDetails; act: NetworkPage['act'] }) {
  return (
    <PlaceButton
      label="Make a copy…"
      field="Copy to…"
      nodes={[node.node]}
      onPick={(under) => {
        void act({ do: 'copy', node: node.node, under }).then((answer) => {
          if (answer.ok) showToast('Copied. The copy is yours to change')
        })
      }}
    />
  )
}

export function ShareButton({ node }: { node: string }) {
  return (
    <Button
      variant="text"
      onClick={() => {
        openShare(node)
      }}
    >
      Share…
    </Button>
  )
}

/** The node's buttons: for its owner Share…, and for everyone else its people, and a copy where one is due. */
export function SharedNodeActions({ node, act }: { node: SharedNodeDetails; act: NetworkPage['act'] }) {
  if (node.owner === node.you) return <ShareButton node={node.node} />
  return (
    <>
      {node.ended && <CopyNode node={node} act={act} />}
      <Button
        variant="text"
        onClick={() => {
          showShare(node.node)
        }}
      >
        People…
      </Button>
    </>
  )
}
