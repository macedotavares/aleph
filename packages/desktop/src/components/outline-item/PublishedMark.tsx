import { useCallback, useState } from 'react'
import type { Block, BlockWithPlacement } from '@aleph/shared'
import { Button } from '../buttons/Button.js'
import { Icon } from '../Icon.js'
import { identityAvailable } from '../../hooks/useIdentity.js'
import { usePublishedState } from '../../hooks/usePublished.js'
import { MARK } from '../../lib/published-words.js'
import { openShare } from '../../lib/sharing-dialogs.js'

// The published mark (docs/plans/n4-publish.md, 4.12 and D21): a globe on the
// node you published, a decoration of the row primitive (rule §10) that
// `OutlineItem` and the page's title draw when their decoration says so and
// the node's facts name the instance it is published on. It sits on the
// row's first line, centred from `--row-first-line-center` as the reference
// count is, in the secondary ink at the count's rest opacity; the accent's
// filled globe says the notes changed since, and a crossed-out one that the
// instance's operator took the node down. A press opens the Share
// window on the node.
//
// Its motion (design-system, Motion): it arrives over `base` when the node is
// published on a row already on screen, and leaves over `quick` when it is
// unpublished, each a fade (rule 4); a row that mounts with it, a page's load
// or a scroll, shows it at once (rule 2). Between its two states the colour
// tweens over `quick` (rule 5). Reduced motion keeps the fades at `quick`.

/** How the mark stands: at rest, fading in on a row already shown, or fading out after its node was unpublished. */
type MarkPhase = 'rest' | 'arrive' | 'leave'

export interface MarkPresence {
  /** The instance the node is published on, or was until its mark left. */
  domain: string
  phase: MarkPhase
  /** The leaving fade ended: the mark goes. */
  onLeft: () => void
}

/** What a row knows of its node's mark: the instance, none (`undefined`), or not yet read (`null`). */
export type MarkFact = string | undefined | null

interface Held {
  /** The fact the row last rendered with. */
  fact: MarkFact
  /** Whether the row has read the fact once: until then nothing shows, and what the first read brings stands at once. */
  known: boolean
  shown: { domain: string; phase: MarkPhase } | null
}

/** The mark at rest for a fact read the first time, as a row mounting with it shows it. */
const atRest = (fact: string | undefined): Held['shown'] => (fact === undefined ? null : { domain: fact, phase: 'rest' })

/** What the row holds as `fact` moves: a mark that comes arrives, one that goes leaves, and a read not landed yet changes nothing. */
function next(held: Held, fact: MarkFact): Held {
  if (fact === null) return { ...held, fact }
  if (!held.known) return { fact, known: true, shown: atRest(fact) }
  if (fact !== undefined) {
    const phase = held.shown === null || held.shown.phase === 'leave' ? 'arrive' : held.shown.phase
    return { fact, known: true, shown: { domain: fact, phase } }
  }
  return { fact, known: true, shown: held.shown === null ? null : { domain: held.shown.domain, phase: 'leave' } }
}

/**
 * The mark a row shows for its `published` fact, held through its leaving
 * fade, or null. `fact` is the instance the node is published on, given only
 * where the row's decoration takes the mark, and null while the row's own
 * read of its node hasn't landed. A row that mounts with the fact, or reads it
 * the first time, shows the mark at rest; a fact that comes while the row is
 * shown makes it arrive, and one that goes makes it leave.
 */
export function usePublishedPresence(fact: MarkFact): MarkPresence | null {
  const [held, setHeld] = useState<Held>(() => ({ fact, known: fact !== null, shown: fact === null ? null : atRest(fact) }))
  // The fact moved since the last render: what the row holds follows it now, in this render.
  const current = held.fact === fact ? held : next(held, fact)
  if (current !== held) setHeld(current)
  const onLeft = useCallback(() => {
    setHeld((h) => (h.fact === undefined ? { ...h, shown: null } : h))
  }, [])
  // A press opens the Share window, so there is no mark where sharing isn't offered.
  return current.shown === null || !identityAvailable() ? null : { ...current.shown, onLeft }
}

/**
 * What a row draws of its node's public copy (docs/plans/n4-publish.md, D21): the globe after the row's details, held
 * through its leaving fade, and `publicNode`, which its text's run turns into Taken down… where the operator took it down.
 */
export function useRowPublished(item: Pick<BlockWithPlacement, 'block' | 'facts'>, liveBlock: Block | null, on: boolean) {
  const publishedFact: MarkFact = item.facts !== undefined ? item.facts.published : liveBlock === null ? null : liveBlock.published
  const mark = usePublishedPresence(on ? publishedFact : undefined)
  const blockId = item.block.id
  return {
    publishedFact,
    publishedMark: mark === null ? null : <PublishedMark blockId={blockId} {...mark} />,
    publicNode: mark === null || mark.phase === 'leave' ? null : { blockId, domain: mark.domain },
  }
}

/** At the end of a page's path: the node above the page whose readers are behind (`useBehindAbove`). */
export const MarkOnPath = ({ blockId, domain }: { blockId: string; domain: string }) => (
  <PublishedMark blockId={blockId} domain={domain} phase="arrive" onLeft={() => {}} />
)

interface PublishedMarkProps extends MarkPresence {
  blockId: string
}

/** The class a phase adds: the fade it plays. */
const PHASE_CLASS: Record<MarkPhase, string> = { rest: '', arrive: ' is-arriving', leave: ' is-leaving' }

export function PublishedMark({ blockId, domain, phase, onLeft }: PublishedMarkProps) {
  // The view's answer for the node, changed or in step; a leaving mark asks with the instance it had.
  const state = usePublishedState(blockId, domain)
  const changed = state === 'changed'
  const down = state === 'taken-down'
  const label = down ? MARK.takenDownBy(domain) : changed ? MARK.changed : MARK.inStep
  const look = `published-mark${changed ? ' is-changed' : ''}${down ? ' is-down' : ''}${PHASE_CLASS[phase]}`
  return (
    <Button
      variant="ghost"
      size="small"
      iconOnly
      className={look}
      title={label}
      aria-label={label}
      tabIndex={phase === 'leave' ? -1 : undefined}
      onMouseDown={(e) => {
        // Focus stays where it is, and the row's own listeners (the marquee, a drag) don't take the press.
        e.preventDefault()
        e.stopPropagation()
      }}
      onClick={(e) => {
        e.stopPropagation()
        if (phase !== 'leave') openShare(blockId, domain)
      }}
      onAnimationEnd={(e) => {
        if (phase === 'leave' && e.target === e.currentTarget) onLeft()
      }}
    >
      {down ? <Icon name="globe_prohibited" size={16} /> : <Icon name="globe" size={16} filled={changed} />}
    </Button>
  )
}
