// The mark on a node that others can open (docs/plans/n4-publish.md, 4.12 and D21; docs/plans/network-2-links.md): a
// globe where everyone can view it (`PublishedMark.tsx`), a link where anyone with its link can open it
// (`LinkMark.tsx`). One button at one place for both, since a node is never both. A press opens the Share window.
//
// Its motion (design-system, Motion): it arrives over `base` where a node already on screen is opened, and leaves over
// `quick` when it is closed, each a fade (rule 4); a row that mounts with it, a page's load or a scroll, shows it at
// once (rule 2). Between its states the colour tweens over `quick` (rule 5). Reduced motion keeps the fades at `quick`.

import { useCallback, useState, type ReactNode } from 'react'
import { identityAvailable } from '../../hooks/useIdentity.js'
import { Button } from '../buttons/Button.js'

/** How the mark stands: at rest, fading in on a row already shown, or fading out after its node was closed. */
type MarkPhase = 'rest' | 'arrive' | 'leave'

export interface Presence<T> {
  /** What the mark says of the node, or said until it left. */
  fact: T
  phase: MarkPhase
  /** The leaving fade ended: the mark goes. */
  onLeft: () => void
}

interface Held<T> {
  /** The fact the row last rendered with. */
  fact: T | undefined | null
  /** Whether the row has read the fact once: until then nothing shows, and what the first read brings stands at once. */
  known: boolean
  shown: { fact: T; phase: MarkPhase } | null
}

/** The mark at rest for a fact read the first time, as a row mounting with it shows it. */
const atRest = <T,>(fact: T | undefined): Held<T>['shown'] => (fact === undefined ? null : { fact, phase: 'rest' })

/** What the row holds as `fact` moves: a mark that comes arrives, one that goes leaves, and a read not landed yet changes nothing. */
function next<T>(held: Held<T>, fact: T | undefined | null): Held<T> {
  if (fact === null) return { ...held, fact }
  if (!held.known) return { fact, known: true, shown: atRest(fact) }
  if (fact !== undefined) {
    const phase = held.shown === null || held.shown.phase === 'leave' ? 'arrive' : held.shown.phase
    return { fact, known: true, shown: { fact, phase } }
  }
  return { fact, known: true, shown: held.shown === null ? null : { fact: held.shown.fact, phase: 'leave' } }
}

/**
 * The mark a row shows for its node's `fact`, held through its leaving fade, or null. `fact` is undefined for a node
 * nobody else can open, and null while the row's own read of its node hasn't landed. A row that mounts with the fact,
 * or reads it the first time, shows the mark at rest; a fact that comes while the row is shown makes it arrive, and
 * one that goes makes it leave.
 */
export function useMarkPresence<T extends string>(fact: T | undefined | null): Presence<T> | null {
  const [held, setHeld] = useState<Held<T>>(() => ({ fact, known: fact !== null, shown: fact === null ? null : atRest(fact) }))
  // The fact moved since the last render: what the row holds follows it now, in this render.
  const current = held.fact === fact ? held : next(held, fact)
  if (current !== held) setHeld(current)
  const onLeft = useCallback(() => {
    setHeld((h) => (h.fact === undefined ? { ...h, shown: null } : h))
  }, [])
  // A press opens the Share window, so there is no mark where sharing isn't offered.
  return current.shown === null || !identityAvailable() ? null : { ...current.shown, onLeft }
}

/** The class a phase adds: the fade it plays. */
const PHASE_CLASS: Record<MarkPhase, string> = { rest: '', arrive: ' is-arriving', leave: ' is-leaving' }

/** The mark's button, with its glyph as `children`. `look` adds the classes of a state, `label` is its name and its tooltip, and `press` opens the Share window. */
export function MarkButton({
  look = '',
  label,
  press,
  phase,
  onLeft,
  children,
}: Pick<Presence<string>, 'phase' | 'onLeft'> & { look?: string; label: string; press: () => void; children: ReactNode }) {
  return (
    <Button
      variant="ghost"
      size="small"
      iconOnly
      className={`published-mark${look}${PHASE_CLASS[phase]}`}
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
        if (phase !== 'leave') press()
      }}
      onAnimationEnd={(e) => {
        if (phase === 'leave' && e.target === e.currentTarget) onLeft()
      }}
    >
      {children}
    </Button>
  )
}
