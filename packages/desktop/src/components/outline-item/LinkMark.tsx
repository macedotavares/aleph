// The link's mark (docs/plans/network-2-links.md, 2b, What step 5 does): on a node of this person's that anyone with
// its link can open, from the moment it opens until it closes, whether or not anyone has come by it. It stands where a
// public node has its globe (`MarkButton.tsx`), on the node's row, beside its page's title and at the end of the path
// of a page inside it. In the accent, filled, it says that the link's readers don't have the latest changes.

import { useHistoryInView } from '../../contexts/HistoryContext.js'
import { useOwnLink } from '../../hooks/useSharedNode.js'
import { LINK_CHOICE, LINK_MARK } from '../../lib/link-words.js'
import { openShare } from '../../lib/sharing-dialogs.js'
import { Icon } from '../Icon.js'
import { MarkButton, useMarkPresence } from './MarkButton.js'

/** The mark of the shared node `blockId`, or nothing while its link opens it to nobody, or while it is someone else's. */
export function LinkMark({ blockId }: { blockId: string }) {
  const own = useOwnLink(blockId)
  const mark = useMarkPresence(useHistoryInView() ? undefined : own?.link)
  if (mark === null) return null
  const behind = own?.behind === true
  return (
    <MarkButton
      look={behind ? ' is-changed' : ''}
      label={behind ? LINK_MARK.changed : LINK_CHOICE[mark.fact]}
      press={() => {
        openShare(blockId)
      }}
      phase={mark.phase}
      onLeft={mark.onLeft}
    >
      <Icon name="link" size={16} filled={behind} />
    </MarkButton>
  )
}
