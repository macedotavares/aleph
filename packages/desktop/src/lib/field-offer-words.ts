// The words of an empty property's mark (backlog #1784,
// docs/plans/fill-from-links.md, Words): its hover when a click fills the
// property, its hover when a click opens the picker, and the picker's
// first row, which takes every node. The mark's accessible name is its
// hover. Names are listed as docs/voice-and-words.md lists them in a line.

import { namesInWords } from './name-words.js'

/** The hover of a mark whose click fills the property. */
export function fillsWords(property: string, names: readonly string[]): string {
  return `Fill ${property} with ${namesInWords(names)}, linked in this node’s text`
}

/** The hover of a mark whose click opens the picker of the nodes. */
export function choosesWords(property: string, names: readonly string[]): string {
  return `Choose ${property} from ${namesInWords(names)}, linked in this node’s text…`
}

/** The picker's first row, which fills the property with every node. */
export function everyNodeWords(names: readonly string[]): string {
  return `${names.length === 2 ? 'Both' : `All ${String(names.length)}`}: ${namesInWords(names)}`
}
