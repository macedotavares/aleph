// A value a test has put there, narrowed for the line after it: a test
// reads `present(x).field` where a `!` would claim the same and say nothing
// when it is wrong.

/** `value`, or a failure naming `what` when there is none. */
export function present<T>(value: T | null | undefined, what = 'a value'): T {
  if (value === null || value === undefined) throw new Error(`expected ${what}`)
  return value
}
