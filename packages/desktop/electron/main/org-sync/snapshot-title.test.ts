// A formula's title on the phone, for a formula with no value yet (FX2 2.10;
// backlog #1569): its text as typed, its links by their labels. Org's
// emphasis is never read in it, so the stars of a multiplication stay.

import { FILE_FORMULA_OPTIONS, formulaShownText, formulaStoredText } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { formulaTitle } from './snapshot.js'

const RENT = 'fe000000-0000-4000-a000-000000000001'

/** The title of a formula typed as `typed`, read from its stored form as the snapshot reads it. */
const titleOf = (typed: string) => formulaTitle(formulaShownText(formulaStoredText(typed, FILE_FORMULA_OPTIONS), FILE_FORMULA_OPTIONS))

describe('a formula’s title on the phone', () => {
  it('keeps the stars of a multiplication', () => {
    expect(titleOf('=2 *3* 4')).toBe('=2 *3* 4')
  })

  it('names each link by its label in brackets, and reads no emphasis around it', () => {
    expect(titleOf(`Yearly =[[id:${RENT}][Rent]] *12* 1`)).toBe('Yearly =[[Rent]] *12* 1')
    expect(titleOf(`=/[[id:${RENT}][Rent]]/ + ~2~`)).toBe('=/[[Rent]]/ + ~2~')
  })
})
