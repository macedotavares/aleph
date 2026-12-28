// Under a row a shared node's link was pasted on (docs/plans/network.md, rule
// 16): what the row waits for until the node comes to it, or why it stays as
// it is. The line arrives and leaves as the state line of another person's
// node does (`useRowRemote`), whose place under the row it takes.

import type { ReactNode } from 'react'
import { usePastedLink, useWaitingWords } from '../hooks/usePastedLink.js'

function Line({ link }: { link: Parameters<typeof useWaitingWords>[0] }) {
  const words = useWaitingWords(link)
  if (words === null) return null
  return (
    <p key={words} className="remote-note remote-note--state" role="status">
      {words}
    </p>
  )
}

/** The line for the row `blockId`; null for a row that waits for no link. */
export function usePastedLinkLine(blockId: string): ReactNode {
  const link = usePastedLink(blockId)
  return link === null ? null : <Line link={link} />
}
