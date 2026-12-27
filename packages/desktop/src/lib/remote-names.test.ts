import { afterEach, describe, expect, it } from 'vitest'
import { referenceAddress, type RemoteHead, type RemoteReference } from '@aleph/shared'
import { cssString, nameRules } from './remote-names.js'

// The stylesheet of names (docs/plans/n5-remote-nodes.md, step 8 and 4.10): a
// stranger's name written into the app's styles. Whatever the name holds, the
// stylesheet parses to one rule pair for it, and the name comes back whole as
// the `content`.

const ANA: RemoteReference = { domain: 'instance.test', author: 'a'.repeat(64), id: '019b0000-0000-7000-8000-000000000001' }
const BEA: RemoteReference = { domain: 'localhost:4100', author: 'b'.repeat(64), id: '019b0000-0000-7000-8000-000000000002' }

const head = (reference: RemoteReference, name: string | null): RemoteHead => ({
  reference,
  state: 'shown',
  row: null,
  name,
  author: null,
  readAt: 1,
})

/** The text a CSS string stands for: its escapes read back (a code point in hex, or a character after a backslash), its quotes taken off. */
function unescaped(css: string): string {
  return css
    .slice(1, -1)
    .replace(/\\(?:([0-9a-f]{1,6}) ?|(.))/gisu, (_, hex: string | undefined, char: string | undefined) =>
      hex === undefined ? (char ?? '') : String.fromCodePoint(parseInt(hex, 16)),
    )
}

/** The rules a stylesheet holding `css` parses to, in the window's own parser. */
function parsed(css: string): CSSStyleRule[] {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  return [...(style.sheet?.cssRules ?? [])] as CSSStyleRule[]
}

afterEach(() => {
  document.head.replaceChildren()
})

describe('a CSS string', () => {
  it('keeps ASCII letters and digits, and escapes every other character', () => {
    expect(cssString('Ab9')).toBe('"Ab9"')
    expect(cssString('a b')).toBe('"a\\20 b"')
    expect(cssString('"')).toBe('"\\22 "')
    expect(cssString('é📚')).toBe('"\\e9 \\1f4da "')
  })
})

describe('the names drawn over pills', () => {
  it('writes nothing for a head with no name', () => {
    expect(nameRules([head(ANA, null), head(BEA, '')])).toBe('')
  })

  it('gives one rule pair for a hostile name, which the parser reads as exactly two rules with the name as the content', () => {
    const name = 'Reading "list" \\ } ; </style> {\nnext line 📚'
    const css = nameRules([head(ANA, name)])
    expect(css).not.toContain('</style>')
    const rules = parsed(css)
    expect(rules).toHaveLength(2)
    const [label, after] = rules
    const address = referenceAddress(ANA)
    expect(label?.selectorText).toContain('.remote-on .web-link[data-href=')
    expect(label?.selectorText).toMatch(/> \.web-link-label$/u)
    expect(label?.style.getPropertyValue('visibility')).toBe('hidden')
    expect(label?.style.getPropertyValue('position')).toBe('absolute')
    expect(after?.selectorText).toMatch(/::after$/u)
    const selectorAddress = /data-href=("[^"]*")/u.exec(after?.selectorText ?? '')?.[1] ?? ''
    expect(unescaped(selectorAddress)).toBe(address)
    expect(unescaped(after?.style.getPropertyValue('content') ?? '')).toBe(name)
  })

  it('gives a rule pair for each named head, in the order of their addresses', () => {
    const rules = parsed(nameRules([head(BEA, 'Books'), head(ANA, 'Films')]))
    expect(rules).toHaveLength(4)
    expect(rules.map((rule) => unescaped(rule.style.getPropertyValue('content') || '""')).filter(Boolean)).toEqual(['Books', 'Films'])
  })
})
