// Under the title of a node someone shares with this person: whose it is,
// what they may do in it, whether their outline holds it nowhere, and People…
// (docs/plans/network-1-people.md, section 8 and 1b.2; Miguel's word, 2026-12-29). A node of their own has no line,
// the copy they keep of one no longer shared with them included (docs/plans/kept-copy.md),
// since Share… in its menu says who has it, and nor does a past version,
// which shares nothing.

import { useHistoryInView } from '../contexts/HistoryContext.js'
import { useSharedWithYou } from '../hooks/useNetwork.js'
import { useNotPlaced } from '../hooks/useNotPlaced.js'
import { PEOPLE_BUTTON, titleLine } from '../lib/network-words.js'
import { openShare } from '../lib/sharing-dialogs.js'
import '../styles/network.css'
import { Button } from './buttons/Button.js'

export function SharedPageLine({ blockId }: { blockId: string }) {
  const node = useSharedWithYou(blockId)
  const inPast = useHistoryInView()
  const notPlaced = useNotPlaced(blockId)
  if (inPast || node === null) return null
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
