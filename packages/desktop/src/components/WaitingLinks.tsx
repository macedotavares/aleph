// The links this person opened that no node has come from yet
// (docs/plans/network.md, rule 16), in Network: what each waits for, or why
// nothing will come, wherever the link was pasted and whatever was closed
// since.

import { dropJoin, useSharedJoins } from '../hooks/usePastedLink.js'
import { joinLine, nodeOf, WAITING_LINKS } from '../lib/sharing-words.js'
import { Button } from './buttons/Button.js'

export function WaitingLinks() {
  const joins = useSharedJoins()
  if (joins.length === 0) return null
  return (
    <section className="network-group">
      <div className="view-group-label">{WAITING_LINKS}</div>
      <ul className="network-list">
        {joins.map((join) => (
          <li key={join.room} className="network-row network-request">
            <div className="network-row-words">
              <span className="network-title">{nodeOf(join.from)}</span>
              <span className="network-about" role="status">
                {joinLine(join)}
              </span>
            </div>
            <Button
              onClick={() => {
                dropJoin(join)
              }}
            >
              {join.state === 'waiting' ? 'Cancel' : 'Dismiss'}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
