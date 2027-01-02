// The published mark (docs/plans/n4-publish.md, 4.12 and D21): a globe on the
// node you published, a decoration of the row primitive (rule §10) that
// `OutlineItem` and the page's title draw when their decoration says so and
// the node's facts name the instance it is published on. It sits on the
// row's first line, centred from `--row-first-line-center` as the reference
// count is, in the secondary ink at the count's rest opacity; the accent's
// filled globe says the notes changed since, and a crossed-out one that the
// instance's operator took the node down. A press opens the Share
// window on the node.
// Its place, its press and its motion are `MarkButton.tsx`'s.

import type { Block, BlockWithPlacement } from '@aleph/shared'
import { Icon } from '../Icon.js'
import { usePublishedState } from '../../hooks/usePublished.js'
import type { OpenAbove } from '../../hooks/useOpenAbove.js'
import type { Decoration } from '../../lib/decoration.js'
import { MARK } from '../../lib/published-words.js'
import { openShare } from '../../lib/sharing-dialogs.js'
import { LinkMark } from './LinkMark.js'
import { MarkButton, useMarkPresence, type Presence } from './MarkButton.js'

export interface MarkPresence extends Omit<Presence<string>, 'fact'> {
  /** The instance the node is published on, or was until its mark left. */
  domain: string
}

/** What a row knows of its node's mark: the instance, none (`undefined`), or not yet read (`null`). */
export type MarkFact = string | undefined | null

/** The mark a row shows for its `published` fact (`useMarkPresence`): the instance the node is published on, given only where the row's decoration takes the mark. */
export function usePublishedPresence(fact: MarkFact): MarkPresence | null {
  const mark = useMarkPresence(fact)
  return mark === null ? null : { domain: mark.fact, phase: mark.phase, onLeft: mark.onLeft }
}

/**
 * What a row draws of its node's public copy (docs/plans/n4-publish.md, D21): the globe after the row's details, held
 * through its leaving fade, or the link's mark on a shared node anyone with its link can open, and `publicNode`, which its text's run turns into Taken down… where the operator took it down.
 */
export function useRowPublished(
  item: Pick<BlockWithPlacement, 'block' | 'facts'>,
  liveBlock: Block | null,
  { published, shared }: Pick<Decoration, 'published' | 'shared'>,
) {
  const publishedFact: MarkFact = item.facts !== undefined ? item.facts.published : liveBlock === null ? null : liveBlock.published
  const mark = usePublishedPresence(published ? publishedFact : undefined)
  const blockId = item.block.id
  return {
    publishedFact,
    // A public node is shared by no link, and its row shows the globe alone.
    publishedMark: mark !== null ? <PublishedMark blockId={blockId} {...mark} /> : published && shared?.root === true ? <LinkMark blockId={blockId} /> : null,
    publicNode: mark === null || mark.phase === 'leave' ? null : { blockId, domain: mark.domain },
  }
}

/** At the end of a page's path: the node above the page that is open by its link, or whose readers are behind (`useOpenAbove`). */
export const MarkOnPath = ({ blockId, domain }: OpenAbove) =>
  domain === undefined ? <LinkMark blockId={blockId} /> : <PublishedMark blockId={blockId} domain={domain} phase="arrive" onLeft={() => {}} />

interface PublishedMarkProps extends MarkPresence {
  blockId: string
}

export function PublishedMark({ blockId, domain, phase, onLeft }: PublishedMarkProps) {
  // The view's answer for the node, changed or in step; a leaving mark asks with the instance it had.
  const state = usePublishedState(blockId, domain)
  const changed = state === 'changed'
  const down = state === 'taken-down'
  const label = down ? MARK.takenDownBy(domain) : changed ? MARK.changed : MARK.inStep
  return (
    <MarkButton
      look={`${changed ? ' is-changed' : ''}${down ? ' is-down' : ''}`}
      label={label}
      press={() => {
        openShare(blockId, domain)
      }}
      phase={phase}
      onLeft={onLeft}
    >
      {down ? <Icon name="globe_prohibited" size={16} /> : <Icon name="globe" size={16} filled={changed} />}
    </MarkButton>
  )
}
