import { describe, expect, it } from 'vitest'
import { linkTintCss, tagMarkCss } from './link-tints.js'

const colors = new Map([['pessoa', 'red'], ['livro', 'teal']] as const)
const tagIds = new Map([['t-pessoa', 'pessoa']])

describe('linkTintCss', () => {
  it("tints a tagged node's links by its tag, and a tag's own by its colour", () => {
    const css = linkTintCss(new Map([['ana', ['pessoa']]]), colors, tagIds)
    expect(css).toBe('.inline-link[data-link-id="ana"],\n.inline-link[data-link-id="t-pessoa"] {\n  --link-tint: var(--tag-red);\n}')
  })

  it('blends several tags, as the bullet does, and leaves out a tag with no colour', () => {
    const css = linkTintCss(new Map([['x', ['pessoa', 'nada', 'livro']]]), colors, new Map())
    expect(css).toContain('--link-tint: color-mix(in oklch, var(--tag-red), var(--tag-teal));')
  })

  it('writes nothing for a node whose tags have no colour, none, or that is in the trash', () => {
    expect(linkTintCss(new Map([['x', ['nada']]]), colors, new Map())).toBe('')
    expect(linkTintCss(new Map([['x', []]]), colors, new Map())).toBe('')
    expect(linkTintCss(new Map([['x', null]]), colors, new Map())).toBe('')
  })

  // The neutral lends a link no colour (2026-10-11): a link to a person tagged
  // with it keeps the accent, and in a blend it stands aside.
  it('leaves the neutral out of a link', () => {
    const withNeutral = new Map([['pessoa', 'neutral'], ['livro', 'teal']] as const)
    const ids = new Map([['t-pessoa', 'pessoa']])
    expect(linkTintCss(new Map([['ana', ['pessoa']]]), withNeutral, ids)).toBe('')
    const css = linkTintCss(new Map([['x', ['pessoa', 'livro']]]), withNeutral, new Map())
    expect(css).toBe('.inline-link[data-link-id="x"] {\n  --link-tint: var(--tag-teal);\n}')
  })
})

describe('tagMarkCss', () => {
  it('draws a # before a tag block’s links inside a formula, and again for one a selection covers', () => {
    const css = tagMarkCss(new Map([['t-b', 'beta'], ['t-a', 'alpha']]))
    expect(css).toContain(".inline-link[data-link-id=\"t-a\"]::before,")
    expect(css).toContain("content: '#';")
    // Every selector stands inside a formula's text, never in a plain row.
    for (const selector of css.split(/\{[^}]*\}/u).flatMap((part) => part.split(',\n')).map((part) => part.trim()).filter(Boolean)) {
      expect(selector.startsWith(':is(.block-title-cell.is-formula, [data-formula-text], .inline-formula) ')).toBe(true)
    }
    // A covered pill keeps its mark in the flow, out of the band's absolute box.
    expect(css).toMatch(/\[data-in-selection\]:not\(\.formula-field \.inline-link\)::before \{[^}]*position: static;/u)
  })

  it('writes nothing with no tag, and the same text for the same tags', () => {
    expect(tagMarkCss(new Map())).toBe('')
    expect(tagMarkCss(new Map([['b', 'b'], ['a', 'a']]))).toBe(tagMarkCss(new Map([['a', 'a'], ['b', 'b']])))
  })
})
