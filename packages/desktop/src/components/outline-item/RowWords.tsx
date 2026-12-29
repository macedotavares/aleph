// What a row says of its node in words (backlog #2190): that readers don't have
// the latest, that it is no longer shared, that you can only view it. They
// follow the text's last word and its tags, in the text's own run of lines, and
// wrap with it. A node's text never shares its width with words: beside the
// text, at the row's end, they took their width from every line of it. What
// stands at a row's end is an icon or a number, in a column of its own
// (`e2e/row-width.spec.ts` measures it).

import { usePublishedState } from '../../hooks/usePublished.js'
import { useReadersBehind, useSharedNode } from '../../hooks/useSharedNode.js'
import { openPublish } from '../../lib/publish-open.js'
import { MARK } from '../../lib/published-words.js'
import { Button } from '../buttons/Button.js'
import { keepFocus } from './PublishedMark.js'

interface RowWordsProps {
  blockId: string
  /** The node is one people share. */
  shared: boolean
  /** The instance the node is published on. */
  domain: string | undefined
}

/** A shared node the person can't change: that it is no longer shared, or that they can only read it. Its own page says so under the title (`SharedPageLine`). */
function RoleWords({ node }: { node: string }) {
  const view = useSharedNode(node)
  if (view === null || view.owner || (!view.ended && view.lock !== 'none')) return null
  return <span className="chip chip--muted">{view.ended ? 'No longer shared' : 'Can view'}</span>
}

/** On a node of yours whose readers have an older version: the words that open the Share window, which says what they would get. On its page they stand in the line under the title (`SharedPageLine`), whose text wraps as a row's does. */
export function ReleaseWords({ blockId, domain }: Pick<RowWordsProps, 'blockId' | 'domain'>) {
  const changed = usePublishedState(blockId, domain) === 'changed'
  const behind = useReadersBehind(blockId)
  if (!changed && !behind) return null
  return (
    <Button
      variant="text"
      className="row-words-release"
      title={changed ? MARK.changed : MARK.linkChanged}
      onMouseDown={keepFocus}
      onClick={(e) => {
        e.stopPropagation()
        if (changed) openPublish(blockId, undefined, domain)
        else openPublish(blockId, 'share')
      }}
    >
      {MARK.release}
    </Button>
  )
}

export function RowWords({ blockId, shared, domain }: RowWordsProps) {
  return (
    <span className="row-words">
      {' '}
      {shared && <RoleWords node={blockId} />}
      <ReleaseWords blockId={blockId} domain={domain} />
    </span>
  )
}
