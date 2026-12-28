// Motion timing, shared by `motion` components and CSS.
//
// These mirror the custom properties in @aleph/look/tokens.css so the two halves of
// the interface move on one clock. If they drift, a row that morphs into the
// hoist title on a 280ms curve lands next to a popover opening on a 180ms one,
// and the screen stops feeling like a single object.
//
// `ease` is fast at the start so a response feels immediate, then settles
// slowly so nothing snaps. Values are seconds, as the library expects.
export const MOTION = {
  /** Focus, chips, press. Short enough to read as a state change, not a move. */
  quick: 0.12,
  /** Popovers, expanding, most things that appear. */
  base: 0.18,
  /** Slow fades: the graph's backdrop, the clone warning leaving. */
  flow: 0.28,
  /** A wait for a pointer or a scroll to be still: `--motion-settle`. */
  settle: 0.2,
  /** cubic-bezier(0.16, 0.84, 0.28, 1) — matches `--ease-out`. */
  ease: [0.16, 0.84, 0.28, 1] as [number, number, number, number],
}

// Travel springs, state tweens (docs/design-system.md, motion rule 5).
// Whatever goes somewhere moves on a spring. One from rest starts gently and
// settles without an edge, so a held Tab or Cmd+Shift+↓ flows from move to
// move, where the `ease-out` tween leapt to full speed at every press. A
// layout animation doesn't carry velocity into the next one (motion starts
// each from rest), so a row still slows at each hand-off. `visualDuration`
// is the time until the motion looks finished; the tail runs on unseen. No
// bounce: a row that wobbles reads as imprecise. `--motion-travel` and
// `--ease-spring` in tokens.css are `row` run to rest, for the few travels
// drawn in CSS.
export const SPRING = {
  /** A row that moves: Tab, a move, the siblings of a row that came or went. */
  row: { type: 'spring', visualDuration: MOTION.base, bounce: 0 },
  /** View-level travel: the hoist title's morph. A little longer than a
   *  row's, since the text crosses the view and changes size; at `flow`
   *  (0.28) it read as slow (2026-09-29). */
  view: { type: 'spring', visualDuration: 0.22, bounce: 0 },
} as const

const reducedMotion =
  typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null

/** Whether the system asks for reduced motion, read at each call. */
export const prefersReducedMotion = (): boolean => reducedMotion?.matches === true

/** A tween for what fades or grows in place. Under reduced motion a fade
 *  stays, at `quick` (motion rule 7), which is what the CSS tokens do. Read
 *  at render, so a change of the setting reaches the next animation. */
export function tween(duration: number = MOTION.base) {
  const reduced = reducedMotion?.matches === true
  return { duration: reduced ? Math.min(duration, MOTION.quick) : duration, ease: MOTION.ease }
}

/** The "editing in N places" badge holds this long, then fades out over
 *  `flow` (`--motion-slow`). The badge passes it to its CSS, and the hook
 *  that shows it unmounts it once the fade is over. */
export const CLONE_WARNING_HOLD_MS = 2200
