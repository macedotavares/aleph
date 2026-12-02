// Seeded violations of the unicorn rules Aleph turns on: old Node idioms, and
// a promise to come back to something that has gone past its date.

// seed: unicorn/prefer-node-protocol
import { readFileSync } from 'fs'

export function modern(source: Record<string, number>): void {
  // seed: unicorn/no-new-buffer
  const buffer = new Buffer('seeded')
  // seed: unicorn/prefer-structured-clone
  const copy = JSON.parse(JSON.stringify(source)) as Record<string, number>
  console.error(buffer, copy, readFileSync)
}

export function throws(flag: boolean): never {
  // seed: unicorn/throw-new-error
  if (flag) throw Error('seeded')
  // seed: unicorn/error-message
  throw new Error()
}

// seed: unicorn/expiring-todo-comments
// TODO [2020-01-01]: seeded, and past its date
export const later = 1
