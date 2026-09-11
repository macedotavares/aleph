// Motion timing, shared by `motion` components and CSS.
//
// These mirror the custom properties in styles/tokens.css so the two halves of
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
  /** Layout: the row morphing into the hoist title, and back. */
  flow: 0.28,
  /** cubic-bezier(0.16, 0.84, 0.28, 1) — matches `--ease-out`. */
  ease: [0.16, 0.84, 0.28, 1] as [number, number, number, number],
}
