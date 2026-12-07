// A value the caller knows is there, narrowed for the line after it. Where a
// `!` claims the same and says nothing when it is wrong, `present` throws an
// error that names what was missing. Tests, harnesses and genuine invariants
// use it; a hot path (typing, Enter, a row render loop, the save path) keeps
// its own guard so no call is added per row.

/** `value`, or a failure naming `what` when there is none. */
export function present<T>(value: T | null | undefined, what = 'a value'): T {
  if (value === null || value === undefined) throw new Error(`expected ${what}`)
  return value
}
