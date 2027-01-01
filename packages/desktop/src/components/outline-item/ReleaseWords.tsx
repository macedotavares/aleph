// Release changes…, on a node of this person's own while readers have an older
// version of it (backlog #2170; docs/plans/network-2-links.md, section 6): after
// its text's last word, where the words wrap with it and take none of its
// width, in the line under its page's title, and at the end of the path of a
// page further inside it. They open the Share window, which says what is new,
// changed and gone. Nothing goes out from here. They go with the release, or
// when the change is taken back. Where the instance's operator took the node
// down, Taken down… stands there instead, and the window says why
// (docs/plans/takedown.md).

import { usePublishedState } from '../../hooks/usePublished.js'
import { MARK } from '../../lib/published-words.js'
import { openShare } from '../../lib/sharing-dialogs.js'
import { Button } from '../buttons/Button.js'

function ShareWords({ blockId, domain, title, words }: { blockId: string; domain?: string | undefined; title: string; words: string }) {
  return (
    <Button
      variant="text"
      className="release-words"
      title={title}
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
      {words}
    </Button>
  )
}

/** At the end of a page's path: the node `blockId`, above the page, has readers who are behind. */
export function ReleaseOnPath({ blockId, domain }: { blockId: string; domain?: string }) {
  return <ShareWords blockId={blockId} domain={domain} title={MARK.changed} words={MARK.release} />
}

/** After a row's text, and under its page's title. `domain`: the instance the node's mark names. */
export function ReleaseWords({ blockId, domain }: { blockId: string; domain: string }) {
  const state = usePublishedState(blockId, domain)
  if (state !== 'changed' && state !== 'taken-down') return null
  return (
    <>
      {' '}
      {state === 'changed' ? (
        <ReleaseOnPath blockId={blockId} domain={domain} />
      ) : (
        <ShareWords blockId={blockId} domain={domain} title={MARK.takenDownBy(domain)} words={MARK.takenDown} />
      )}
    </>
  )
}
