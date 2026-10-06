import { describe, expect, it } from 'vitest'
import { linkTintCss } from './link-tints.js'

const colors = new Map([['pessoa', 'red'], ['livro', 'teal']] as const)
const tagIds = new Map([['t-pessoa', 'pessoa']])

describe('linkTintCss', () => {
  it("tints a tagged node's links by its tag, and a tag's own by its colour", () => {
    const css = linkTintCss([{ blockId: 'ana', tags: ['pessoa'] }], colors, tagIds)
    expect(css).toBe('.inline-link[data-link-id="ana"],\n.inline-link[data-link-id="t-pessoa"] {\n  --link-tint: var(--tag-red);\n}')
  })

  it('blends several tags, as the bullet does, and leaves out a tag with no colour', () => {
    const css = linkTintCss([{ blockId: 'x', tags: ['pessoa', 'nada', 'livro'] }], colors, new Map())
    expect(css).toContain('--link-tint: color-mix(in oklab, var(--tag-red), var(--tag-teal));')
  })

  it('writes nothing for a node whose tags have no colour', () => {
    expect(linkTintCss([{ blockId: 'x', tags: ['nada'] }], colors, new Map())).toBe('')
  })
})
