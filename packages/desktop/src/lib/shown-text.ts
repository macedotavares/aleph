// What a surface shows for a node it names (backlog #1641): the node's text
// with each formula in its sentence drawn as its value, as the row itself
// draws it at rest. The one function every surface naming another row goes
// through: a link's pill, the link picker's rows, a search's results, the
// crumbs, the tabs, the Graph's labels. The file and every stored label keep
// the formula (FX5 2.8): only what is drawn changes.
//
// A surface gives the text it would show (a label, or a node's text as
// plain text) and, when it holds it, the node's text as the index keeps it.
// A label alone is matched to its node's text read from the main process
// (`read_sentences`), every node asked before the next microtask in one
// call, kept for the window's life and read again when a change set names
// the node (`block:<id>`). The values are the window's store's
// (`formula-values.ts`), heard from then on: a value that changes draws again
// wherever it shows. A text that holds no `{=` is returned as it is, with
// nothing read or held.

import { contentToPlainText, inlineCellKey, inlineFormulaSpans, shownPlainText, type SentenceText } from '@aleph/shared'
import { readSentences } from './formula-ipc.js'
import { formulaValueOf, holdFormulaValue, noteFormulaValues, subscribeFormulaValues } from './formula-values.js'
import { inlineValueText } from './inline-formula-dom.js'

type Subscribe = (topic: string, callback: () => void) => () => void

/** Each node's text as read: its text, null for a node holding no formula in its sentence or gone. */
const texts = new Map<string, string | null>()
/** The nodes heard, by their `block:<id>` subscriptions. */
const heard = new Map<string, () => void>()
const listeners = new Set<() => void>()
let through: Subscribe | null = null
/** Nodes to read at the next microtask, in one call. */
let asking: Set<string> | null = null

function notify(): void {
  for (const l of listeners) l()
}

/** Hear every change of what a shown text draws: a node's text read, or a value. */
export function subscribeShownText(listener: () => void): () => void {
  listeners.add(listener)
  const offValues = subscribeFormulaValues(listener)
  return () => {
    listeners.delete(listener)
    offValues()
  }
}

/** The nodes read: their texts kept, their values held and heard through `subscribe`, the newest taking the place of one held. */
function take(asked: readonly string[], read: Readonly<Record<string, SentenceText>>, subscribe: Subscribe): void {
  if (through !== subscribe) return
  const values: Record<string, SentenceText['values'][string]> = {}
  for (const id of asked) {
    const sentence = read[id]
    texts.set(id, sentence?.text ?? null)
    for (const [key, kept] of Object.entries(sentence?.values ?? {})) {
      holdFormulaValue(key, kept, subscribe)
      values[key] = kept
    }
  }
  noteFormulaValues(values)
  notify()
}

function readSoon(id: string, subscribe: Subscribe): void {
  const first = asking === null
  asking ??= new Set()
  asking.add(id)
  if (!first) return
  queueMicrotask(() => {
    const now = [...(asking ?? [])]
    asking = null
    if (now.length === 0) return
    readSentences(now)
      .then((read) => {
        take(now, read, subscribe)
      })
      .catch(() => {
        // why: a label keeps what it shows; the next change set naming the node reads it again.
      })
  })
}

/** The node's text as held, undefined while it is read; heard from then on. */
function textOf(id: string, subscribe: Subscribe): string | null | undefined {
  if (through !== subscribe) {
    for (const off of heard.values()) off()
    heard.clear()
    texts.clear()
    through = subscribe
  }
  if (!heard.has(id)) {
    heard.set(
      id,
      subscribe(`block:${id}`, () => {
        readSoon(id, subscribe)
      }),
    )
    readSoon(id, subscribe)
  }
  return texts.get(id)
}

/** `text` with each formula in it as `…`: a label whose node is still being read, as a chip shows a value pending. */
function pendingShape(text: string): string {
  let out = ''
  let at = 0
  for (const [from, to] of inlineFormulaSpans(text)) {
    out += `${text.slice(at, from)}…`
    at = to
  }
  return out + text.slice(at)
}

/**
 * What a surface shows for node `id`, which it names by `text` (a label, or
 * the node's text as plain text): `text` with each formula in the node's
 * sentence as its value, its error's token or `…` while pending. `content`,
 * the node's text as the index keeps it, when the surface holds it; else it
 * is read. A `text` that is no longer the node's plain text (a label of its
 * own, an older name) shows as it is.
 */
export function shownText(id: string, text: string, subscribe: Subscribe, content?: string): string {
  if (!text.includes('{=')) return text
  const source = content ?? textOf(id, subscribe)
  if (source === undefined) return pendingShape(text)
  if (source?.includes('{=') !== true) return text
  const plain = contentToPlainText(source)
  if (plain !== text && plain.trim() !== text.trim()) return text
  const shown = shownPlainText(source, (body) => {
    const key = inlineCellKey(id, body)
    holdFormulaValue(key, undefined, subscribe)
    return inlineValueText(body, formulaValueOf(key))
  })
  return plain === text ? shown : shown.trim()
}

/** Forget every text and subscription: for tests. */
export function forgetShownText(): void {
  for (const off of heard.values()) off()
  heard.clear()
  texts.clear()
  listeners.clear()
  through = null
  asking = null
}
