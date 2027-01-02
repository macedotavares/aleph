// Taken down…, on a node of this person's own that the operator of its
// instance took down (docs/plans/takedown.md): after its text's last word and
// its tags, where it wraps with them and takes none of the text's width, and
// in the line under its page's title. A press opens the Share window, which
// says who, when and why. A public node whose readers are behind says so by its
// filled globe alone (`PublishedMark`, backlog #2231).

import { usePublishedState } from '../../hooks/usePublished.js'
import { MARK } from '../../lib/published-words.js'
import { openShare } from '../../lib/sharing-dialogs.js'
import { Button } from '../buttons/Button.js'

/** `domain`: the instance the node's mark names. */
export function TakenDownWords({ blockId, domain }: { blockId: string; domain: string }) {
  if (usePublishedState(blockId, domain) !== 'taken-down') return null
  return (
    <>
      {' '}
      <Button
        variant="text"
        className="taken-down-words"
        title={MARK.takenDownBy(domain)}
        onMouseDown={(e) => {
          // Focus stays where it is, and the row's own listeners (the caret, the marquee, a drag) don't take the press.
          e.preventDefault()
          e.stopPropagation()
        }}
        onClick={(e) => {
          e.stopPropagation()
          openShare(blockId, domain)
        }}
      >
        {MARK.takenDown}
      </Button>
    </>
  )
}
