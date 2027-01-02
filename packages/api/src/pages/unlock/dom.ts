// The browser's half of building a page: elements made one by one, and every text put in as a text.

import { buildMarkup, type Maker } from '../build.js'
import type { View } from './view.js'

const SVG = 'http://www.w3.org/2000/svg'
const DRAWN: ReadonlySet<string> = new Set(['svg', 'path', 'circle', 'rect'])

const maker: Maker<Element | DocumentFragment> = {
  element(name, attributes, parent) {
    const element = DRAWN.has(name) ? document.createElementNS(SVG, name) : document.createElement(name)
    for (const [attribute, value] of attributes) element.setAttribute(attribute, value)
    parent.append(element)
    return element
  },
  text(text, parent) {
    parent.append(text)
  },
}

/** The tags' colours, in a sheet the script fills: an address of colours would tell the instance which the node has. */
const colours = new CSSStyleSheet()

/** Puts `view` in the place of what `main` shows. */
export function show(main: HTMLElement, { title, body, rules }: View): void {
  const built = document.createDocumentFragment()
  buildMarkup<Element | DocumentFragment>(body, built, maker)
  colours.replaceSync(rules.join('\n'))
  document.adoptedStyleSheets = [colours]
  main.replaceChildren(built)
  if (title !== null) document.title = title
}
