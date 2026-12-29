import { useCallback, useState, type MouseEvent } from 'react'
import { Button } from '../buttons/Button.js'
import { Icon } from '../Icon.js'
import type { Behind } from '../../hooks/useMarkOnPath.js'
import { usePublishedState } from '../../hooks/usePublished.js'
import { useOpenByLink, useReadersBehind } from '../../hooks/useSharedNode.js'
import { AUDIENCES } from '../../lib/network-words.js'
import { openPublish } from '../../lib/publish-open.js'
import { MARK } from '../../lib/published-words.js'

// The published mark (docs/plans/n4-publish.md, 4.12 and D21): a globe on the
// node you published, a decoration of the row primitive (rule §10) that
// `OutlineItem` and the page's title draw when their decoration says so and
// the node's facts name the instance it is published on. It sits on the
// row's first line, centred from `--row-first-line-center` as the reference
// count is, in the secondary ink at the count's rest opacity; the accent's
// filled globe says the notes changed since. The words "Release changes…"
// stand beside it on the page's title (backlog #2170); a row has them after
// its text (`RowWords`), since nothing with words stands beside a row's text.
// A press opens the Share window, which says what readers would get before
// anything goes out. A node anyone with its
// link can open has the link's mark in the globe's place, from the moment the
// link opens it, so whoever writes in it knows before anyone has come
// (backlog #2193).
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
  return current.shown === null ? null : { ...current.shown, onLeft }
}

interface PublishedMarkProps extends MarkPresence {
  blockId: string
  /** The words beside the globe, once the notes changed: where the mark has room of its own. */
  words?: boolean
}

/** The class a phase adds: the fade it plays. */
const PHASE_CLASS: Record<MarkPhase, string> = { rest: '', arrive: ' is-arriving', leave: ' is-leaving' }

export function PublishedMark({ blockId, domain, phase, onLeft, words = false }: PublishedMarkProps) {
  // The view's answer for the node, changed or in step; a leaving mark asks with the instance it had.
  const state = usePublishedState(blockId, domain)
  const changed = state === 'changed'
  const opensByLink = useOpenByLink(blockId) !== null
  const label = changed ? MARK.changed : MARK.inStep
  const says = words && changed
  // The words show the way; the tooltip says why.
  const look = `published-mark${changed ? ' is-changed' : ''}${PHASE_CLASS[phase]}`
  // One mark a row: the link's says more (`LinkButton`).
  if (opensByLink && !words) return null
  return (
    <Button
      variant="ghost"
      size="small"
      iconOnly={!says}
      className={look}
      title={label}
      aria-label={says ? undefined : label}
      tabIndex={phase === 'leave' ? -1 : undefined}
      onMouseDown={keepFocus}
      onClick={(e) => {
        e.stopPropagation()
        if (phase !== 'leave') openPublish(blockId, undefined, domain)
      }}
      onAnimationEnd={(e) => {
        if (phase === 'leave' && e.target === e.currentTarget) onLeft()
      }}
    >
      <Icon name="globe" size={16} filled={changed} />
      {says && <ReleaseWords />}
    </Button>
  )
}

const ReleaseWords = () => <span className="published-mark-words">{MARK.release}</span>

/** The same words on the page of a node of yours that people read by its link, while they don't have your latest; nothing for any other. */
export function ReleaseMark({ blockId }: { blockId: string }) {
  return useReadersBehind(blockId) ? <ReleaseButton blockId={blockId} icon="link" /> : null
}

/** The link's mark, on a node anyone with its link can open: its tooltip says what the link lets people do, and a press opens the Share window. */
export function LinkButton({ blockId }: { blockId: string }) {
  const open = useOpenByLink(blockId)
  if (open === null) return null
  const label = AUDIENCES.find(({ id }) => id === open)?.label
  return (
    <Button
      variant="ghost"
      size="small"
      iconOnly
      className="published-mark"
      title={label}
      aria-label={label}
      onMouseDown={keepFocus}
      onClick={shareOf(blockId)}
    >
      <Icon name="link" size={16} />
    </Button>
  )
}

/** Focus stays where it is, and the row's own listeners (the marquee, a drag) don't take the press. */
export function keepFocus(e: MouseEvent): void {
  e.preventDefault()
  e.stopPropagation()
}

const shareOf = (blockId: string) => (e: MouseEvent) => {
  e.stopPropagation()
  openPublish(blockId, 'share')
}

/** The press itself, where whoever draws it knows readers are behind. */
export function ReleaseButton({ blockId, icon }: Behind) {
  return (
    <Button
      variant="ghost"
      size="small"
      className="published-mark is-changed"
      title={icon === 'globe' ? MARK.changed : MARK.linkChanged}
      onMouseDown={keepFocus}
      onClick={shareOf(blockId)}
    >
      <Icon name={icon} size={16} filled={icon === 'globe'} />
      <ReleaseWords />
    </Button>
  )
}
