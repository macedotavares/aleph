import { SPRING } from './motion.js'

// The page's glide to the caret's line in writing mode (backlog #2140): how
// far the line stands from its height, closed along the row spring, the
// motion a row takes when it moves. Critically damped, so the page starts
// from rest, gains speed and settles on the line without overshooting,
// whatever the display's rate. A new move of the line before it rests keeps
// the speed the page has, so a held Enter flows with no restart at each
// press. Pure, for tests.

/**
 * The spring's rate, per second: the row spring's, as Motion makes it from a
 * `visualDuration` with no bounce (its stiffness is (2π / (1.2 × duration))²
 * and its damping critical). About 3% of a move is left at 180 ms.
 */
const RATE = (2 * Math.PI) / (1.2 * SPRING.row.visualDuration)
/** A frame's time at 60 Hz: the first step of a glide that starts from rest, and the travel `LANDED` bounds. */
const FRAME_MS = 1000 / 60
/** The longest step a glide takes as one: after a stall it goes on from where it was. */
const FRAME_MOST_MS = 100
/** Close enough to land, in pixels: the line this near its height, and a frame's travel this short. */
const LANDED = 0.5

/** A glide: the line's distance from its height in pixels (below it is positive), how fast that changes per second, and the last step's time (0 at rest). */
export interface PageGlide {
  off: number
  speed: number
  at: number
}

/** A glide at rest: the line at its height. */
export function restingGlide(): PageGlide {
  return { off: 0, speed: 0, at: 0 }
}

/** Whether the glide is under way. */
export function gliding(glide: PageGlide): boolean {
  return glide.off !== 0 || glide.speed !== 0
}

/**
 * One step of the glide, to `now` in ms: the distance closes along the spring
 * and its speed carries. Close enough, it lands at 0, at rest. A glide that
 * starts from rest takes a frame's step, so the page moves in the frame of the
 * change.
 */
export function glideStep(glide: PageGlide, now: number): void {
  if (!gliding(glide)) {
    glide.at = 0
    return
  }
  const ms = glide.at === 0 ? FRAME_MS : Math.min(Math.max(now - glide.at, 0), FRAME_MOST_MS)
  glide.at = now
  const s = ms / 1000
  const decay = Math.exp(-RATE * s)
  const c = glide.speed + RATE * glide.off
  const off = (glide.off + c * s) * decay
  const speed = (glide.speed - RATE * c * s) * decay
  if (Math.abs(off) < LANDED && Math.abs(speed) * (FRAME_MS / 1000) < LANDED) {
    glide.off = 0
    glide.speed = 0
    glide.at = 0
    return
  }
  glide.off = off
  glide.speed = speed
}
