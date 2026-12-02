// Seeded violations of the core limits. A line `// seed: <rule>` names the
// rule the next line must be reported under (aleph-rules.test.ts).

export function empties(): void {
  // seed: no-empty
  if (Math.random() > 2) {
  }
}

export function deep(a: boolean): number {
  let n = 0
  if (a) {
    if (a) {
      if (a) {
        if (a) {
          // seed: max-depth
          if (a) n++
        }
      }
    }
  }
  return n
}

// seed: max-params
export function wide(a: number, b: number, c: number, d: number, e: number, f: number): number {
  return a + b + c + d + e + f
}

// seed: complexity
export function branchy(n: number): number {
  let r = 0
  if (n === 1) r += 1
  if (n === 2) r += 2
  if (n === 3) r += 3
  if (n === 4) r += 4
  if (n === 5) r += 5
  if (n === 6) r += 6
  if (n === 7) r += 7
  if (n === 8) r += 8
  if (n === 9) r += 9
  if (n === 10) r += 10
  if (n === 11) r += 11
  if (n === 12) r += 12
  if (n === 13) r += 13
  if (n === 14) r += 14
  if (n === 15) r += 15
  if (n === 16) r += 16
  if (n === 17) r += 17
  if (n === 18) r += 18
  if (n === 19) r += 19
  if (n === 20) r += 20
  if (n === 21) r += 21
  return r
}

export function logs(): void {
  // seed: no-console
  console.log('seeded')
}

export function evaluates(code: string): void {
  // seed: no-eval
  eval(code)
  // seed: no-new-func
  new Function(code)
}
