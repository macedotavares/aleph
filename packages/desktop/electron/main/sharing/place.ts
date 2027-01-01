// Where a member's computer stands in a shared node, judged against the stay it holds (docs/plans/accepted-stay.md,
// rule R2). A stay is one membership of the person in the node, named by the number of the grant that began it
// (`kept-copy-id.ts`, `stayOf`). The computer holds the stay its person said yes to, and the log the relay sent names
// the last stay of theirs and whether it ended. This file compares the two, and nothing else: `standing.ts` reads the
// stays and acts on the answer.

/** What a computer does with a node after the log was read whole: carry on, move to a later stay, end, or wait. */
export type Place = 'holds' | 'moved' | 'ended' | 'behind'

/**
 * Rule R2's table. `held` is the stay this computer holds, null where a join by the person's word hasn't landed yet.
 * `now` is the last stay the log names for the person, null where it names none, and whether that stay ended.
 * `accepted` is whether an accept of theirs in the log names the grant of `now`: they said yes to it on some computer.
 */
export function placeOf(held: number | null, now: { stay: number | null; ended: boolean }, accepted: boolean): Place {
  if (now.stay === null) return 'behind'
  // A join by the person's word records the stay the log names once it lands: it holds while that stay runs.
  if (held === null) return now.ended ? 'ended' : 'holds'
  if (now.stay < held) return 'behind'
  if (now.stay === held) return now.ended ? 'ended' : 'holds'
  // A later stay is theirs only by their yes. Without it, or once it ended too, the stay this computer held ends here.
  return !now.ended && accepted ? 'moved' : 'ended'
}
