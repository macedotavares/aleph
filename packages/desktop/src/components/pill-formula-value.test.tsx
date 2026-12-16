// A clone of a row holding a formula in its sentence is drawn as a pill
// (`PillWidget`), and the pill shows each formula's value at rest, as the
// row's first place does (backlog #1644). Until then the pill drew the
// formula's chip from its HTML and nothing painted it, so the second place
// showed the formula's text.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { inlineCellKey, present } from '@aleph/shared'
import { PillWidget } from './PillWidget.js'
import { forgetFormulaValues } from '../lib/formula-values.js'

const BLOCK = 'b1644'
const BODY = '12*3'

vi.mock('../lib/formula-ipc.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/formula-ipc.js')>()),
  readFormulaValues: vi.fn(async (ids: string[]) =>
    Object.fromEntries(ids.filter((id) => id === inlineCellKey(BLOCK, BODY)).map((id) => [id, { value: { kind: 'number', value: 36 } }])),
  ),
}))

afterEach(() => {
  forgetFormulaValues()
})

describe('a pill whose text holds a formula', () => {
  it('paints the formula’s chip with its value, closed', async () => {
    render(<PillWidget content={`the price is {=${BODY}}`} blockId={BLOCK} onDetach={vi.fn()} row />)
    const chip = present(document.querySelector<HTMLElement>('.clone-pill .inline-formula'))
    await waitFor(() => {
      expect(chip.getAttribute('data-formula-value')).toBe('36')
    })
    expect(chip.classList.contains('is-open')).toBe(false)
  })

  it('leaves a pill with no formula unpainted', () => {
    render(<PillWidget content="a plain line" blockId={BLOCK} onDetach={vi.fn()} row />)
    expect(document.querySelector('.clone-pill .inline-formula')).toBeNull()
  })
})
