// Walking a trail (TR1, docs/plans/trails.md): where a page sits on the
// trail it was opened from, and where previous and next lead.
//
// A page is on a trail when the parent it shows the block through, the last
// entry of its path, is a trail: hoisting a stop from a trail's page, a step
// along it, and a References junction all open the stop that way. The path
// is view state already, so Back and Forward carry the trail with them, and a
// side trail is the entry before it: a trail that holds the trail the page
// is on.
//
// Every child of a trail is a stop, in order, the trail's own rows (Bush's
// comments) included: they are read in turn like the rest. Pure, no I/O.

export interface TrailStep {
  /** The page's place on the trail, from 1. */
  position: number
  count: number
  prev: string | null
  next: string | null
}

/** Where `blockId` sits among a trail's stops, or null when it isn't one of them. */
export function trailStep(stops: readonly string[], blockId: string): TrailStep | null {
  const i = stops.indexOf(blockId)
  if (i < 0) return null
  return {
    position: i + 1,
    count: stops.length,
    prev: i > 0 ? stops[i - 1]! : null,
    next: i < stops.length - 1 ? stops[i + 1]! : null,
  }
}

/**
 * Where the way back from a side trail's last stop leads on the trail that
 * holds it: the stop after the side trail, so the reading goes on, or the
 * side trail itself when it is the last stop there. Null when the outer
 * trail doesn't hold it.
 */
export function returnStop(outerStops: readonly string[], sideTrailId: string): string | null {
  const step = trailStep(outerStops, sideTrailId)
  if (step === null) return null
  return step.next ?? sideTrailId
}
