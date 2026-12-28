// What a person can do with a node others are in, wherever it is listed or
// opened (docs/plans/network.md): put it in their outline, copy one that is no
// longer shared, and see who is in it.

import type { SharedNodeDetails } from '@aleph/shared'
import type { NetworkPage } from '../hooks/useNetwork.js'
import { PLACE_WORDS } from '../lib/network-words.js'
import { openShare, showShare } from '../lib/sharing-dialogs.js'
import { showToast } from '../lib/toast.js'
import { Button } from './buttons/Button.js'
import { PlaceButton } from './PlaceButton.js'

const PLACING = {
  place: PLACE_WORDS,
  copy: { button: 'Make a copy…', field: 'Copy to…', done: 'Copied. The copy is yours to change' },
} as const

/** Gives the node a place in the outline, where it stays live, or puts a copy there that is the person's own. */
function PlaceNode({ node, act, by }: { node: SharedNodeDetails; act: NetworkPage['act']; by: keyof typeof PLACING }) {
  const words = PLACING[by]
  return (
    <PlaceButton
      label={words.button}
      field={words.field}
      nodes={[node.node]}
      onPick={(under) => {
        void act({ do: by, node: node.node, under }).then((answer) => {
          if (answer.ok) showToast(words.done)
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

/** The node's buttons: for its owner Share…, and for everyone else its people, and a place in their outline or a copy where either is due. */
export function SharedNodeActions({ node, act }: { node: SharedNodeDetails; act: NetworkPage['act'] }) {
  if (node.owner === node.you) return <ShareButton node={node.node} />
  return (
    <>
      {(node.ended || !node.placed) && <PlaceNode node={node} act={act} by={node.ended ? 'copy' : 'place'} />}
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
