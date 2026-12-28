import type { RemoteHead, RemoteReference } from '@aleph/shared'
import { now } from '@aleph/shared/clock'
import { checkForChanges } from '../hooks/useRemoteLink.js'
import { markTip } from '../lib/remote-words.js'
import { Button } from './buttons/Button.js'
import { Icon } from './Icon.js'

// The mark of a row that is another person's node (docs/plans/n5-remote-nodes.md,
// 4.6 and 4.8): Fluent's `person_circle` at the row's end, where the published
// mark stands, a decoration of the row primitive (rule §10) that follows
// `outline-item/PublishedMark.tsx`. Its tooltip says who wrote the node and when
// it was read, or where it is being read from; a press runs Check for changes.
// It rests in the published mark's ink while the node is shown or being read,
// and stands back in the faint ink for any other state, whose line under the
// row says why. That ink tweens over `quick` (motion rule 6), and the mark
// itself never arrives or leaves on its own: it comes and goes with its row.

/** The states the mark rests in: the node as it is now, or on its way. */
const AT_REST = new Set<RemoteHead['state']>(['shown', 'reading'])

export function RemoteMark({ reference, head }: { reference: RemoteReference; head: RemoteHead | null }) {
  // Before the first answer the node is being read, from the instance the file names.
  const shown: RemoteHead = head ?? { reference, state: 'reading', row: null, name: null, author: null, readAt: null }
  const tip = markTip(shown, now())
  return (
    <Button
      variant="ghost"
      size="small"
      iconOnly
      className={AT_REST.has(shown.state) ? 'remote-mark' : 'remote-mark is-faint'}
      title={tip}
      aria-label={tip}
      onMouseDown={(e) => {
        // Focus stays where it is, and the row's own listeners (the marquee, a drag) don't take the press.
        e.preventDefault()
        e.stopPropagation()
      }}
      onClick={(e) => {
        e.stopPropagation()
        void checkForChanges(reference)
      }}
    >
      <Icon name="person_circle" size={16} />
    </Button>
  )
}
