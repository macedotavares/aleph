// What a person can do with a node others are in, wherever it is listed or
// opened (docs/plans/network.md): put it in their outline, copy one that is no
// longer shared, and see who is in it.

import { useState } from 'react'
import type { SharedNodeDetails } from '@aleph/shared'
import type { NetworkPage } from '../hooks/useNetwork.js'
import { openShare, showShare } from '../lib/sharing-dialogs.js'
import { showToast } from '../lib/toast.js'
import { Button } from './buttons/Button.js'
import { MoveToPicker } from './picker/MoveToPicker.js'

const PLACING = {
  place: { button: 'Add to outline…', field: 'Add to…', done: 'It’s in your outline, and in your files' },
  copy: { button: 'Make a copy…', field: 'Copy to…', done: 'Copied. The copy is yours to change' },
} as const

/** Gives the node a place in the outline, where it stays live, or puts a copy there that is the person's own. */
function PlaceButton({ node, act, by }: { node: SharedNodeDetails; act: NetworkPage['act']; by: keyof typeof PLACING }) {
  const words = PLACING[by]
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <>
      <Button
        variant="text"
        onClick={(e) => {
          setAnchor(e.currentTarget)
        }}
      >
        {words.button}
      </Button>
      {anchor !== null && (
        <MoveToPicker
          anchorEl={anchor}
          blockIds={[node.node]}
          parentId={null}
          placeholder={words.field}
          onMove={(under) => {
            void act({ do: by, node: node.node, under }).then((answer) => {
              if (answer.ok) showToast(words.done)
            })
          }}
          onClose={() => {
            setAnchor(null)
          }}
        />
      )}
    </>
  )
}

/** The node's buttons: for its owner Share…, and for everyone else its people, and a place in their outline or a copy where either is due. */
export function SharedNodeActions({ node, act }: { node: SharedNodeDetails; act: NetworkPage['act'] }) {
  if (node.owner === node.you)
    return (
      <Button
        variant="text"
        onClick={() => {
          openShare(node.node)
        }}
      >
        Share…
      </Button>
    )
  return (
    <>
      {(node.ended || !node.placed) && <PlaceButton node={node} act={act} by={node.ended ? 'copy' : 'place'} />}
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
