// Seeded violations of the sonarjs rules Aleph turns on: complexity a person
// cannot hold, the same code twice, conditions that say nothing.

// seed: sonarjs/cognitive-complexity
export function nested(a: boolean, b: boolean): number {
  let n = 0
  if (a) {
    if (b) {
      if (a) {
        if (b) {
          if (a) {
            if (b) n++
          }
        }
      }
    }
  }
  return n
}

export function first(items: number[]): number {
  let total = 0
  for (const item of items) total += item
  total *= 2
  return total
}

// seed: sonarjs/no-identical-functions
export function second(items: number[]): number {
  let total = 0
  for (const item of items) total += item
  total *= 2
  return total
}

export function labels(): string[] {
  // seed: sonarjs/no-duplicate-string
  const a = 'a label long enough to count'
  const b = 'a label long enough to count'
  const c = 'a label long enough to count'
  const d = 'a label long enough to count'
  const e = 'a label long enough to count'
  return [a, b, c, d, e]
}

export function conditions(x: boolean, y: boolean, flag: boolean): number {
  let n = 0
  // seed: sonarjs/no-identical-expressions
  if (x && x) n++
  if (x) {
    n++
    // seed: sonarjs/no-identical-conditions
  } else if (x) {
    n--
  }
  // seed: sonarjs/no-collapsible-if
  if (x) {
    if (y) n++
  }
  // seed: sonarjs/no-redundant-boolean
  if (flag == true) n++
  return n
}

export function branches(x: boolean, y: boolean): number {
  let n = 0
  if (x) {
    n += 1
    n *= 2
    n -= 3
    // seed: sonarjs/no-duplicated-branches
  } else if (y) {
    n += 1
    n *= 2
    n -= 3
  }
  // seed: sonarjs/no-all-duplicated-branches
  if (x) {
    n += 3
  } else {
    n += 3
  }
  return n
}

export function remembers(): number {
  // seed@2: sonarjs/no-commented-code
  const kept = 1
  // const old = compute(1, 2);
  // return old + 1;
  return kept
}
