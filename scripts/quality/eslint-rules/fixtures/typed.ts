// Seeded violations of typescript-eslint's strict and stylistic type-checked
// sets, the ones that matter most to Aleph: a promise nobody awaits, a value
// of unknown shape trusted, a condition that cannot vary.

async function job(): Promise<number> {
  await Promise.resolve()
  return 1
}

/** @deprecated Use job. */
function stale(): void {}

// seed: @typescript-eslint/consistent-type-definitions
export type Shape = { width: number }

// seed: @typescript-eslint/require-await
export async function idle(): Promise<number> {
  return 1
}

export async function typed(value: unknown, maybe: string | null, list: string[]): Promise<void> {
  // seed: @typescript-eslint/no-floating-promises
  job()
  // seed: @typescript-eslint/no-misused-promises
  list.forEach(async (item) => {
    await job()
    console.error(item)
  })
  // seed: @typescript-eslint/no-explicit-any
  const anything: any = list
  // seed: @typescript-eslint/no-unsafe-assignment
  const loose = JSON.parse('{}')
  // seed: @typescript-eslint/no-unsafe-member-access
  console.error(loose.field, anything)
  // seed: @typescript-eslint/no-non-null-assertion
  const sure: string = maybe!
  // seed: @typescript-eslint/ban-ts-comment
  // @ts-ignore
  const ignored: number = 'x'
  // seed: @typescript-eslint/no-unnecessary-condition
  if (list === null) console.error(sure, ignored)
  // seed: @typescript-eslint/no-unnecessary-type-assertion
  const same = list as string[]
  // seed: @typescript-eslint/restrict-template-expressions
  console.error(`value ${value}`, same)
  // seed: @typescript-eslint/only-throw-error
  throw 'seeded'
}

export function more(maybe: string | null, list: string[]): void {
  // seed: @typescript-eslint/prefer-nullish-coalescing
  const text = maybe || 'none'
  // seed: @typescript-eslint/no-deprecated
  stale()
  // seed: @typescript-eslint/use-unknown-in-catch-callback-variable
  void job().catch((error) => {
    console.error(error)
  })
  // seed: @typescript-eslint/no-unused-vars
  const unusedLocal = 1
  // seed: @typescript-eslint/no-confusing-void-expression
  const result = list.forEach(() => undefined)
  // seed: @typescript-eslint/no-implied-eval
  setTimeout('job()', 1)
  console.error(text, result)
}

export async function waits(): Promise<void> {
  // seed: @typescript-eslint/await-thenable
  await 1
}
