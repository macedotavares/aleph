// Markup built as elements, for the page that unlocks a private link (docs/plans/network-2-links.md,
// R8): the text there is a stranger's and stands beside the link's secret, so none of it is ever read
// as markup. The reader below understands only what this folder's templates are written in, reads
// nothing but the templates' own strings, and puts each value in as a text or as an attribute's value.

import { readMarkup, type Html } from './html.js'

/** What makes the elements: a browser's document (`unlock/dom.ts`), or a test's. */
export interface Maker<Node> {
  element: (name: string, attributes: ReadonlyMap<string, string>, parent: Node) => Node
  text: (text: string, parent: Node) => void
}

/** Every element a template here may name. Nothing that loads, runs, frames or sends is among them. */
const ELEMENTS: ReadonlySet<string> = new Set(
  'a article bdi blockquote code dd details div dl dt em footer h1 li mark p pre s span strong summary u ul svg path circle rect'.split(' '),
)
const ATTRIBUTES: ReadonlySet<string> = new Set(
  (
    'aria-hidden aria-label class data-code data-header href open rel role ' + 'cx cy d fill height r rx stroke stroke-linecap transform viewBox width x y'
  ).split(' '),
)
/** Where a link of the page may lead: another site, another place in this page, and Aleph. */
const LEADS_TO = /^(?:https?:\/\/|mailto:|#|aleph:\/\/link\?)/

const NAME = /^[A-Za-z][A-Za-z0-9-]*/
const SPACE = /^\s+/

const refuse = (what: string): never => {
  throw new Error(`build: ${what}`)
}

interface Opening {
  name: string
  attributes: Map<string, string>
  /** The attribute whose value is being read, in quotes. */
  reading: string | null
}

/** One reading of a markup, whose templates may end and go on anywhere, inside an element's tag too. */
class Builder<Node> {
  readonly #make: Maker<Node>
  /** The elements that are open, the place the markup goes first. */
  readonly #open: Array<{ node: Node; name: string }>
  #tag: Opening | null = null
  /** The text since the last tag, kept so that one stretch of text is one node, as a parser makes it. */
  #text = ''

  constructor(make: Maker<Node>, into: Node) {
    this.#make = make
    this.#open = [{ node: into, name: '' }]
  }

  #last(): { node: Node; name: string } {
    return this.#open.at(-1) ?? refuse('more elements are closed than opened')
  }

  #endText(): void {
    if (this.#text !== '') this.#make.text(this.#text, this.#last().node)
    this.#text = ''
  }

  /** The element whose tag just ended. `alone` says that the tag closed itself. */
  #endTag({ name, attributes }: Opening, alone: boolean): void {
    for (const [attribute, value] of attributes) {
      if (!ATTRIBUTES.has(attribute)) refuse(`no template writes the attribute ${attribute}`)
      if (attribute === 'href' && !LEADS_TO.test(value)) refuse('a link leads where no link may')
    }
    const node = this.#make.element(name, attributes, this.#last().node)
    if (!alone) this.#open.push({ node, name })
    this.#tag = null
  }

  /** Reads what `rest` starts with inside a tag, and answers what follows it. */
  #inTag(tag: Opening, rest: string): string {
    if (tag.reading !== null) {
      const end = rest.indexOf('"')
      const value = end === -1 ? rest : rest.slice(0, end)
      tag.attributes.set(tag.reading, (tag.attributes.get(tag.reading) ?? '') + value)
      if (end === -1) return ''
      tag.reading = null
      return rest.slice(end + 1)
    }
    const [space] = SPACE.exec(rest) ?? []
    if (space !== undefined) return rest.slice(space.length)
    if (rest.startsWith('/>')) {
      this.#endTag(tag, true)
      return rest.slice(2)
    }
    if (rest.startsWith('>')) {
      this.#endTag(tag, false)
      return rest.slice(1)
    }
    const [name = refuse(`a tag holds ${rest.slice(0, 20)}`)] = NAME.exec(rest) ?? []
    tag.attributes.set(name, '')
    const after = rest.slice(name.length)
    if (!after.startsWith('=')) return after
    if (!after.startsWith('="')) refuse('an attribute’s value stands in no quotes')
    tag.reading = name
    return after.slice(2)
  }

  /** Reads what `rest` starts with between tags, and answers what follows it. */
  #between(rest: string): string {
    const start = rest.indexOf('<')
    const text = start === -1 ? rest : rest.slice(0, start)
    if (text.includes('&')) refuse('a template writes a character as itself')
    this.#text += text
    if (start === -1) return ''
    this.#endText()
    const closes = rest.startsWith('</', start)
    const at = start + (closes ? 2 : 1)
    const [name = refuse(`a template holds ${rest.slice(start, start + 20)}`)] = NAME.exec(rest.slice(at)) ?? []
    const after = rest.slice(at + name.length)
    if (!closes) {
      if (!ELEMENTS.has(name)) refuse(`no template writes the element ${name}`)
      this.#tag = { name, attributes: new Map(), reading: null }
      return after
    }
    if (this.#open.pop()?.name !== name || !after.startsWith('>')) refuse(`</${name}> closes another element`)
    return after.slice(1)
  }

  written(template: string): void {
    let rest = template
    while (rest !== '') rest = this.#tag === null ? this.#between(rest) : this.#inTag(this.#tag, rest)
  }

  value(text: string): void {
    // Nothing, which the templates write where an attribute is left out.
    if (text === '') return
    const tag = this.#tag
    if (tag === null) this.#text += text
    else if (tag.reading === null) refuse('a value stands outside the quotes of an attribute')
    else tag.attributes.set(tag.reading, (tag.attributes.get(tag.reading) ?? '') + text)
  }

  end(): void {
    this.#endText()
    if (this.#tag !== null || this.#open.length !== 1) refuse('a template ends with an element open')
  }
}

/** Builds `markup` inside `into`. Throws for a template of a form this folder doesn't use, before any text could mean something else. */
export function buildMarkup<Node>(markup: Html, into: Node, make: Maker<Node>): void {
  const builder = new Builder(make, into)
  readMarkup(markup, {
    written: (template) => {
      builder.written(template)
    },
    value: (text) => {
      builder.value(text)
    },
  })
  builder.end()
}
