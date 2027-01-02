// Under the title of a node someone shares with this person: whose it is,
// what they may do in it, whether their outline holds it nowhere, and People…
// (docs/plans/network-1-people.md, section 8 and 1b.2; Miguel's word, 2026-12-29). On a node of their own that
// everyone can view: that it is, Taken down… where its instance's operator took it down, and Share… (docs/plans/network-2-links.md,
// section 6); it is there all the time, so nothing below it moves as the person types. Any other node of their own has no line,
// the copy they keep of one no longer shared with them included (docs/plans/kept-copy.md),
// since Share… in its menu says who has it, and nor does a past version,
// which shares nothing.

import { useBlock } from '../hooks/useBlock.js'
import { useHistoryInView } from '../contexts/HistoryContext.js'
import { useSharedWithYou } from '../hooks/useNetwork.js'
import { useNotPlaced } from '../hooks/useNotPlaced.js'
import { identityAvailable } from '../hooks/useIdentity.js'
import { PEOPLE_BUTTON, SHARE_BUTTON, titleLine } from '../lib/network-words.js'
import { EVERYONE } from '../lib/published-words.js'
import { openShare } from '../lib/sharing-dialogs.js'
import '../styles/network.css'
import { Button } from './buttons/Button.js'
import { TakenDownWords } from './outline-item/TakenDownWords.js'

function EveryoneLine({ blockId }: { blockId: string }) {
  const domain = useBlock(blockId).block?.published
  if (domain === undefined || !identityAvailable()) return null
  return (
    <div className="shared-page-line">
      <span className="network-about">{EVERYONE.canView}</span>
      <TakenDownWords blockId={blockId} domain={domain} />
      <Button
        variant="text"
        onClick={() => {
          openShare(blockId, domain)
        }}
      >
        {SHARE_BUTTON}
      </Button>
    </div>
  )
}

export function SharedPageLine({ blockId }: { blockId: string }) {
  const node = useSharedWithYou(blockId)
  const inPast = useHistoryInView()
  const notPlaced = useNotPlaced(blockId)
  if (inPast) return null
  if (node === null) return <EveryoneLine blockId={blockId} />
  return (
    <div className="network-line shared-page-line">
      <span className="network-about">{titleLine(node, notPlaced)}</span>
      <Button
        variant="text"
        onClick={() => {
          openShare(blockId)
        }}
      >
        {PEOPLE_BUTTON}
      </Button>
    </div>
  )
}
