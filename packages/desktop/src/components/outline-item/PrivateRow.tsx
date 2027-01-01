// A node the list of a shared node keeps a place for and this person doesn't
// have (docs/plans/private-rows.md): a grey row reading "private node", where
// it stands among the others, its tooltip saying whose it is.
//
// It draws through `BlockRowShell`, the layout `OutlineItem` itself draws
// through, and it is no `OutlineItem`: there is no block behind it, and every
// part of that row (its editor, fold, menu, drag, counts) reads one. Passing
// the shell no block and no placement keeps it out of the visible-rows model,
// so no caret, selection, drag or key reaches it, and the rows around it act
// as if they stood side by side.
//
// Its states: one node; the count of those past a run's first fifty. It comes
// and goes with its list, at once.

import { PRIVATE_NODE_LABEL, type PrivateRowPlace } from '@aleph/shared'
import { othersOf, privateNodeWords, useSharedNode, useSharedRoles, type SharedNodesStore, type SharedReplica } from '../../hooks/useSharedNode.js'
import { sharedOf } from '../../lib/decoration.js'
import { privateEntries, type PrivateEntry } from '../../lib/private-rows.js'
import { BlockBullet } from '../BlockBullet.js'
import { BlockRowShell } from '../BlockRowShell.js'
import '../../styles/shared.css'

interface PrivateRowProps {
  entry: PrivateEntry
  /** The node whose list it is in, and the nodes above that, from the page's top. */
  parentId: string
  ancestorIds: readonly string[]
}

const nothing = (): void => undefined

/** The grey row of `entry`. */
export function PrivateRow({ entry, parentId, ancestorIds }: PrivateRowProps) {
  const place = sharedOf(useSharedRoles(), parentId, ancestorIds)
  return <PrivateRowIn entry={entry} node={place?.node ?? parentId} />
}

/** The grey rows a list draws for `places`, one run of them. */
export function PrivateRows({ places, parentId, ancestorIds }: Omit<PrivateRowProps, 'entry'> & { places: readonly PrivateRowPlace[] | undefined }) {
  return privateEntries(places).map((entry) => <PrivateRow key={`${entry.kind}:${entry.id}`} entry={entry} parentId={parentId} ancestorIds={ancestorIds} />)
}

/** The grey row in the shared node `node`. `replica` and `store` are a test's. */
export function PrivateRowIn({ entry, node, replica, store }: { entry: PrivateEntry; node: string; replica?: SharedReplica; store?: SharedNodesStore }) {
  const view = useSharedNode(node, replica, store)
  const words = privateNodeWords(view === null ? [] : othersOf(view))
  return (
    <BlockRowShell
      rowClassName="private-row"
      dndDisabled
      bullet={<BlockBullet inert glyph="dot" hasHiddenContent={false} collapsed={false} onToggleCollapse={nothing} onHoist={nothing} />}
      content={
        entry.kind === 'private' ? (
          <div className="block-editor-input private-row-text">
            <span role="note" title={words} aria-label={`${PRIVATE_NODE_LABEL}. ${words}`}>
              {PRIVATE_NODE_LABEL}
            </span>
          </div>
        ) : (
          <div className="block-editor-input private-row-text">
            {entry.count.toLocaleString('en')} more {PRIVATE_NODE_LABEL}
            {entry.count === 1 ? '' : 's'}
          </div>
        )
      }
    />
  )
}
