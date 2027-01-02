// A person on one line: a disc with their initial, their name, and their
// full handle after it, as the Share window and Network draw everyone
// (docs/plans/network.md, rule 25: the full handle always shows).

import { initialOf } from '../lib/name-words.js'
import '../styles/shared.css'

export function PersonLine({ name, handle, note }: { name: string; handle?: string | null | undefined; note?: string | undefined }) {
  return (
    <span className="person-line">
      <span className="person-disc" aria-hidden="true">
        {initialOf(name)}
      </span>
      <span className="person-words">
        <span className="person-name">
          {name}
          {note !== undefined && <span className="person-note"> {note}</span>}
        </span>
        {/* Someone with no name is called by their handle, which is said once. */}
        {handle != null && handle !== name && <span className="person-handle">{handle}</span>}
      </span>
    </span>
  )
}
