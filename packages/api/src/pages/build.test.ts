// The page that unlocks a private link builds its elements from the templates the instance writes as
// markup. What it builds is what a browser's parser makes of that markup, and a text is always a text.

import { publishedBlock } from '@aleph/identity'
import type { PublishedBlock } from '@aleph/shared'
import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5'
import { describe, expect, it } from 'vitest'
import { day } from '../test-support/instance.js'
import { ana } from '../test-support/parties.js'
import { buildMarkup, type Maker } from './build.js'
import { html, type Html } from './html.js'
import { nodeView, shelve, stateView, type About } from './unlock/view.js'

interface Built {
  name: string
  attributes: Record<string, string>
  children: Array<Built | string>
}

const maker: Maker<Built> = {
  element(name, attributes, parent) {
    const made = { name, attributes: Object.fromEntries(attributes), children: [] }
    parent.children.push(made)
    return made
  },
  text: (text, parent) => void parent.children.push(text),
}

const built = (markup: Html): Built['children'] => {
  const into: Built = { name: '', attributes: {}, children: [] }
  buildMarkup(markup, into, maker)
  return into.children
}

/** What a browser's parser makes of the markup as a text. */
function parsed(markup: Html): Built['children'] {
  const read = (node: DefaultTreeAdapterTypes.ChildNode): Built | string => {
    if ('value' in node) return node.value
    if (!('tagName' in node)) throw new Error(`the markup holds a ${node.nodeName}`)
    const attributes = Object.fromEntries(node.attrs.map(({ name, value }) => [name, value]))
    return { name: node.tagName, attributes, children: node.childNodes.map(read) }
  }
  return parseFragment(String(markup)).childNodes.map(read)
}

const HOSTILE = [
  '<script>alert(1)</script>',
  '"><img src=x onerror=alert(1)>',
  "' onclick='alert(1)",
  '</article><h1>',
  '&lt;b&gt; &amp;',
  '<!-- -->',
  '${1}',
  '[[https://x.example/"onclick="a][<b>]]',
]
const ABOUT: About = { name: '<b>Ana</b>', handle: '@ana@aleph.example', domain: 'aleph.example' }
const LINK = 'https://aleph.example/@ana/node#part'

/** A node whose every field and row holds `text`. */
function nodeOf(text: string): PublishedBlock[] {
  const block = (id: string, extra: Partial<Parameters<typeof publishedBlock>[0]> = {}) =>
    publishedBlock({ id, author: ana.key, content: text, createdAt: day(1), updatedAt: day(1), publishedAt: day(12), ...extra })
  const properties = [
    {
      name: text,
      values: [
        { type: 'free' as const, raw: text },
        { type: 'boolean' as const, raw: 'true' },
        { type: 'date' as const, raw: '2026-10-08' },
      ],
    },
    { name: 'Near', values: [{ type: 'free' as const, raw: text, refBlockId: 'quote' }] },
  ]
  return [
    block('node', { children: ['row', 'code', 'quote'], note: text, task: 'done', tags: ['stay'], tagColors: [{ name: 'stay', color: 'green' }], properties }),
    block('row', {
      content: 'See [[id:quote][the *quote*]], [[https://tides.example][the tides]] and ~code~',
      children: ['quote'],
      task: 'todo',
      icon: '⛵',
      properties,
    }),
    block('code', { kind: 'code', codeHeader: text }),
    block('quote', { kind: 'quote', tags: ['stay', 'quiet'], tagColors: [{ name: 'quiet', color: '#3a7bd5' }], note: text }),
  ]
}

describe('markup built as elements', () => {
  it.each(HOSTILE)('is what a browser’s parser makes of it, with every text a text: %s', (text) => {
    const shelf = shelve({ is: 'release', release: { v: 1, number: 1, released_at: '2026-12-12T10:00:00Z', blocks: nodeOf(text) } })
    const { body } = nodeView(shelf, { text: 'part', node: null, from: 0 }, ABOUT, LINK)
    expect(built(body)).toEqual(parsed(body))
  })

  it('is, for each thing a link can open', () => {
    for (const is of ['named', 'edit', 'reset', 'older', 'refused', 'unsupported', 'unreachable'] as const) {
      const { body } = stateView({ is }, ABOUT, LINK)
      expect(built(body)).toEqual(parsed(body))
    }
  })

  it('refuses a template that could make a text mean something else', () => {
    /** A template of these strings with a text between each two, which no formatter mends. */
    const of = (...strings: string[]): Html => html(Object.assign(strings, { raw: strings }), ...strings.slice(1).map(() => 'x'))
    const to = (href: string): Html => html`<a href="${href}">x</a>`
    const wrong: Html[] = [
      of('<script>', '</script>'),
      of('<img src="', '" />'),
      of('<a onclick="', '">x</a>'),
      of('<p class=', '>x</p>'),
      of('<p class=x>x</p>'),
      of('<p ', '>x</p>'),
      of('<', '>x</p>'),
      of('<p>x</div>'),
      of('<p>x'),
      of('<p'),
      of('x</p>'),
      of('<p>&amp;</p>'),
      of('<!-- x -->'),
      ...['javascript:alert(1)', ' javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'aleph://id/1', '//x.example', '/v1/people', 'data:text/html,x'].map(to),
    ]
    for (const markup of wrong) expect(() => built(markup), String(markup)).toThrow(/^build: /)
  })
})
