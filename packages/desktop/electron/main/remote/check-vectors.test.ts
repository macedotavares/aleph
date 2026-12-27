// Every refusal among the published format's block vectors shows nothing when
// it arrives under a reference (the N5 plan's step 6, D11), and every case that
// passes shows under its own author and id alone. It reads the file
// `@aleph/identity` holds itself to, as `identity/signed-block-vectors.test.ts`
// does.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { SignedBlockVectors } from '@aleph/identity'
import { describe, expect, it } from 'vitest'
import { checked } from './check.js'

const vectors = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../../shared/fixtures/signed-block-vectors.json'), 'utf8')) as SignedBlockVectors

/** A case's value as it would arrive, and the author and id it names, or none when it has none. */
function arriving(vector: SignedBlockVectors['blocks'][number]): { value: unknown; author: string; id: string } {
  const value: unknown = vector.text === undefined ? vector.signed : JSON.parse(vector.text)
  const block = (value as { block?: { author?: unknown; id?: unknown } } | null)?.block
  return { value, author: typeof block?.author === 'string' ? block.author : 'a'.repeat(64), id: typeof block?.id === 'string' ? block.id : 'none' }
}

describe('the block vectors under a reference', () => {
  const refusals = vectors.blocks.filter((vector) => vector.expect !== 'ok')
  const passing = vectors.blocks.filter((vector) => vector.expect === 'ok')

  it('hold refusals of every kind, so that an empty file cannot pass', () => {
    expect(refusals.length).toBeGreaterThan(30)
    expect(new Set(refusals.map((vector) => vector.expect))).toEqual(
      new Set(['malformed', 'unknown-version', 'bad-statement', 'wrong-device', 'bad-signature', 'removed', 'no-grant', 'bad-grant']),
    )
  })

  it.each(refusals.map((vector) => [vector.name, vector] as const))('%s shows nothing', (_, vector) => {
    const { value, author, id } = arriving(vector)

    const verdict = checked(value, { author, id, removals: vector.removals })

    const state = vector.expect === 'unknown-version' ? 'newer' : vector.expect === 'removed' ? 'removed' : 'unchecked'
    expect(verdict).toEqual({ ok: false, state })
  })

  it.each(passing.map((vector) => [vector.name, vector] as const))('%s shows under its own author and id alone', (_, vector) => {
    const { value, author, id } = arriving(vector)

    expect(checked(value, { author, id, removals: vector.removals })).toEqual({ ok: true, fingerprint: vector.fingerprint })
    expect(checked(value, { author: 'b'.repeat(64), id, removals: vector.removals })).toEqual({ ok: false, state: 'unchecked' })
    expect(checked(value, { author, id: `${id}-other`, removals: vector.removals })).toEqual({ ok: false, state: 'unchecked' })
  })
})
