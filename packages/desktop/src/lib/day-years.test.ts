import { describe, expect, it } from 'vitest'
import { dayYearCss } from './day-years.js'

const A = 'aa000000-0000-4000-a000-000000000001'
const B = 'aa000000-0000-4000-a000-000000000002'
const C = 'aa000000-0000-4000-a000-000000000003'

describe('dayYearCss', () => {
  it('names a year after each link to a day outside this one, grouped and ordered', () => {
    const css = dayYearCss(
      [
        { blockId: C, iso: '2027-09-25' },
        { blockId: A, iso: '2026-10-10' },
        { blockId: B, iso: '2025-01-01' },
      ],
      2026,
    )
    expect(css).toBe(
      `.inline-link[data-link-id="${B}"]::after {\n  content: " 2025";\n}\n` +
        `.inline-link[data-link-id="${C}"]::after {\n  content: " 2027";\n}`,
    )
  })

  it('writes nothing for days of this year, and skips a date it cannot read', () => {
    expect(dayYearCss([{ blockId: A, iso: '2026-05-01' }, { blockId: B, iso: 'soon' }], 2026)).toBe('')
  })
})
