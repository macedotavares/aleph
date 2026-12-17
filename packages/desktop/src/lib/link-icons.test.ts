import { describe, expect, it } from 'vitest'
import { linkIconCss } from './link-icons.js'

describe("a node's icon before its links", () => {
  it('writes no rule for no icon', () => {
    expect(linkIconCss(new Map())).toBe('')
  })

  it("draws each node's icon in its links' ::before, in the order of their ids", () => {
    const css = linkIconCss(
      new Map([
        ['b2', '🧭'],
        ['a1', '👋🏽'],
      ]),
    )
    expect(css.indexOf('[data-link-id="a1"]')).toBeLessThan(css.indexOf('[data-link-id="b2"]'))
    expect(css).toContain('.inline-link[data-link-id="b2"]::before {\n  content: "🧭" !important;')
    expect(css).toContain('.inline-link[data-link-id="a1"]::before {\n  content: "👋🏽" !important;')
  })

  it("keeps the icon on a selected link, its band in the link's background", () => {
    const css = linkIconCss(new Map([['a1', '🧭']]))
    expect(css).toContain(`.inline-link[data-link-id="a1"][data-in-selection='']::before {\n  position: static;\n  background: none;`)
    expect(css).toContain(`.inline-link[data-link-id="a1"][data-in-selection=''] {\n  background-image: linear-gradient(var(--selection), var(--selection));`)
  })

  it('escapes a quote or a backslash in what it writes', () => {
    expect(linkIconCss(new Map([['a"1', '\\']]))).toContain('.inline-link[data-link-id="a\\"1"]::before {\n  content: "\\\\" !important;')
  })
})
