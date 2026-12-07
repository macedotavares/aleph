import { present } from '@aleph/shared'
import { splitQuoted } from './aliases.js'

// A field's heading and part-of switch per tag that carries it
// (docs/plans/inverse-by-tag.md): two keys on the definition's heading,
// written only while a tag differs from the field's own `:INVERSE:` and
// `:PART_OF:`.
//
//   :INVERSE_FOR: #reunião "Reuniões" #ideia ""
//   :PART_OF_FOR: #reunião nil
//
// A tag by its name with `#`, then its setting: a heading quoted as
// org-roam quotes `:ALIASES:` (`""` for none, its holders left in
// References), or `t` and `nil`. Emacs reads both with
// `split-string-and-unquote` (checked in batch Emacs, 2026-11-13).

/** A tag's heading for a field's holders: `''` for none. */
export interface TagInverse {
  tag: string
  name: string
}

/** Whether a tag's holders are part of the field's value. */
export interface TagPartOf {
  tag: string
  partOf: boolean
}

/** Pairs of a `#tag` and the word after it; a word with no tag before it is skipped. */
function pairs(text: string): Array<[tag: string, value: string]> {
  const ws = splitQuoted(text)
  const out: Array<[string, string]> = []
  for (let i = 0; i < ws.length; i++) {
    const w = present(ws[i])
    if (!w.startsWith('#') || w.length < 2 || i + 1 >= ws.length) continue
    out.push([w.slice(1), present(ws[i + 1])])
    i++
  }
  return out
}

export function parseInverseFor(text: string): TagInverse[] {
  return pairs(text).map(([tag, name]) => ({ tag, name }))
}

export function parsePartOfFor(text: string): TagPartOf[] {
  return pairs(text).flatMap(([tag, v]) => (v === 't' || v === 'nil' ? [{ tag, partOf: v === 't' }] : []))
}

const quote = (s: string) => `"${s.replace(/[\\"]/gu, '\\$&')}"`

export function formatInverseFor(entries: readonly TagInverse[]): string {
  return entries.map((e) => `#${e.tag} ${quote(e.name)}`).join(' ')
}

export function formatPartOfFor(entries: readonly TagPartOf[]): string {
  return entries.map((e) => `#${e.tag} ${e.partOf ? 't' : 'nil'}`).join(' ')
}
