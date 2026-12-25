import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { z } from 'zod'
import { signedBlock, signedHandleClaim, signedHandleRelease, signedProfile, signedTombstone } from './schemas.js'

// The schema of each signed document is held to `@aleph/identity`'s judge over the vectors:
// what the judge accepts fits the schema, and what it calls malformed or of an unknown version
// doesn't. A case refused for another reason may go either way, since the schema names a
// statement's purpose, which the judge reports as `bad-statement`.

interface Case {
  name: string
  expect: string
  signed?: unknown
  text?: string
  other?: unknown
}

const here = import.meta.dirname

function groupsOf(file: string, names: readonly string[]): Record<string, Case[]> {
  const read = JSON.parse(readFileSync(path.resolve(here, '../../fixtures', file), 'utf8')) as Record<string, Case[]>
  return Object.fromEntries(names.map((name) => [name, read[name] ?? []]))
}

// N2's `changes` are left out, because no route carries a change.
const GROUPS: Record<string, Case[]> = {
  ...groupsOf('signed-block-vectors.json', ['blocks', 'profiles']),
  ...groupsOf('instance-vectors.json', ['tombstones', 'claims', 'releases']),
}

const SCHEMAS: ReadonlyArray<[string, z.ZodType]> = [
  ['blocks', signedBlock],
  ['profiles', signedProfile],
  ['tombstones', signedTombstone],
  ['claims', signedHandleClaim],
  ['releases', signedHandleRelease],
]

/** The documents a case holds: its one, parsed from text when held so, and the second card of the case that has two. */
function documentsOf(vector: Case): unknown[] {
  const first: unknown = vector.text === undefined ? vector.signed : JSON.parse(vector.text)
  return vector.other === undefined ? [first] : [first, vector.other]
}

describe.each(SCHEMAS)('the schema of %s', (group, schema) => {
  const cases = GROUPS[group] ?? []

  it('accepts every case the judge accepts', () => {
    const refused = cases.filter((vector) => vector.expect === 'ok' && documentsOf(vector).some((value) => !schema.safeParse(value).success))
    expect(refused.map((vector) => vector.name)).toEqual([])
  })

  it('refuses every case the judge calls malformed or of an unknown version', () => {
    const accepted = cases.filter(
      (vector) =>
        (vector.expect === 'malformed' || vector.expect === 'unknown-version') && documentsOf(vector).some((value) => schema.safeParse(value).success),
    )
    expect(accepted.map((vector) => vector.name)).toEqual([])
  })
})

describe('the schemas', () => {
  it('read more than 100 cases, so an empty file cannot pass', () => {
    expect(Object.values(GROUPS).flat().length).toBeGreaterThan(100)
  })

  it('stay out of the main entry of the package', () => {
    expect(readFileSync(path.resolve(here, '../index.ts'), 'utf8')).not.toContain('instance-api')
  })
})
