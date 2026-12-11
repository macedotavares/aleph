// A formula in a sentence, `{=…}`, as the file holds it (FX5 step 2,
// docs/plans/fx5-formulas-in-a-sentence.md 2.5 and 2.8).
//
// Org knows nothing of `{=…}`: a marker inside one can open or close a span.
// The writer ends with the zero-width spaces that stop it
// (`escapeInlineFormulas`), measured in Emacs. `uniorg-parse` ports
// org-element's object parser, so it checks here, on every run, that a
// written heading holds no markup starting or ending inside a formula. The
// headings are the ones the plan measured and the seeded set the writer's
// own tests use (`@aleph/shared`, `formula/inline-samples.ts`).
//
// The file's reader of a label (`flattenOrgLabel`) and the windows' (`contentToPlainText`)
// are twins: both read a formula as `{=` + its body with each link by its label + `}`.

import { describe, expect, it } from 'vitest'
import { unified } from 'unified'
import uniorgParse from 'uniorg-parse'
import { INLINE_FORMULA_MEASURED, contentPieces, contentToPlainText, inlineFormulaSamples, inlineFormulaSpans, present, writeInline } from '@aleph/shared'
import { flattenOrgLabel } from './links.js'

type Node = Record<string, unknown> & { type: string }

/** The objects under `node`, uniorg's tree read with no claim about its types. */
function kids(node: unknown): Node[] {
  const children = typeof node === 'object' && node !== null && 'children' in node ? node.children : null
  if (!Array.isArray(children)) return []
  return children.filter((c): c is Node => typeof c === 'object' && c !== null && typeof (c as { type?: unknown }).type === 'string')
}
interface Found {
  type: string
  /** `[start, end)` in the title, markers included. */
  start: number
  end: number
}

const EMPHASIS = new Set(['bold', 'italic', 'underline', 'strike-through'])
const SCRIPT = new Set(['superscript', 'subscript'])
/** The title starts after `* `. */
const LEAD = 2

/**
 * Every object uniorg reads in a heading's title, with its place. uniorg
 * gives a place only for an object's contents, so each object's own is
 * worked out from its siblings', and a walk that ends anywhere but at its
 * parent's end throws: a shape this does not know never passes for clean.
 */
function objectsOf(title: string): Found[] {
  const ast: unknown = unified().use(uniorgParse).parse(`* ${title}\n`)
  const headline = present(kids(present(kids(ast)[0]))[0])
  const found: Found[] = []
  const walk = (parent: Node, from: number, to: number): void => {
    let at = from
    for (const node of kids(parent)) {
      const start = at
      at = endOf(node, start, walk)
      if (node.type !== 'text') found.push({ type: node.type, start, end: at })
    }
    if (at !== to) throw new Error(`uniorg's objects end at ${String(at)}, their parent at ${String(to)}: ${JSON.stringify(title)}`)
  }
  walk(headline, 0, title.length)
  return found
}

/** Where the object `node`, which starts at `start`, ends; its contents are walked on the way. */
function endOf(node: Node, start: number, walk: (parent: Node, from: number, to: number) => void): number {
  const value = node['value']
  if (node.type === 'text' && typeof value === 'string') return start + value.length
  if ((node.type === 'code' || node.type === 'verbatim') && typeof value === 'string') return start + value.length + 2
  const begin = node['contentsBegin']
  const end = node['contentsEnd']
  if (typeof begin !== 'number' || typeof end !== 'number') throw new Error(`an object with no place: ${JSON.stringify(node)}`)
  walk(node, begin - LEAD, end - LEAD)
  if (EMPHASIS.has(node.type)) return end - LEAD + 1
  if (node.type === 'link') return end - LEAD + 2
  // A script in braces closes with one; a bare one ends with its contents.
  if (SCRIPT.has(node.type)) return end - LEAD + (begin - LEAD - start - 1)
  throw new Error(`an object this check does not know: ${node.type}`)
}

/**
 * uniorg backs off one character before a marker and matches its regex
 * there with `^` able to match mid-line, so beside another `=` or `~` it
 * reads a marker Emacs does not (`inline-code-crosscheck.test.ts`). Such a
 * title is left to the measure in Emacs.
 */
const UNIORG_MISREADS = /[~=][~=]/u

/** The formulas of `title` whose markup uniorg reads otherwise than Aleph, as text for a failure. */
function slips(title: string): string[] {
  const formulas = inlineFormulaSpans(title)
  const underlined = contentPieces(title)
    .filter((p) => p.kind === 'formula')
    .map((p) => (p.em ?? []).includes('underline'))
  const out: string[] = []
  for (const o of objectsOf(title)) {
    if (o.type === 'link') continue
    formulas.forEach(([from, to], k) => {
      const inside = (o.start >= from && o.start < to) || (o.end > from && o.end <= to)
      // An underlined formula, `_{=1}_`. uniorg tries a subscript first at a
      // `_` and takes the formula's braces for its own. Emacs (31.1, Org
      // 9.8.7) tries the underline first, measured on `(_{=1}_)` and
      // `*_{=1}_*`: the heading is right as written.
      const underline = o.type === 'subscript' && o.start === from - 1 && o.end === to && underlined[k] === true
      if (inside && !underline) out.push(`${o.type} at ${String(o.start)} to ${String(o.end)}, the formula at ${String(from)} to ${String(to)}`)
    })
  }
  return out
}

describe('a formula in a sentence, in the file', () => {
  it('holds no markup that starts or ends inside it for uniorg, on the headings measured in Emacs', () => {
    for (const [, escaped] of INLINE_FORMULA_MEASURED) expect(slips(escaped), JSON.stringify(escaped)).toEqual([])
    // The same headings as typed, before the writer's escapes: uniorg reads markup inside them, as Emacs does.
    const typed = INLINE_FORMULA_MEASURED.filter(([before, after]) => before !== after).map(([before]) => before)
    expect(typed.length).toBe(8)
    for (const title of typed) expect(slips(title), JSON.stringify(title)).not.toEqual([])
  })

  it('holds none on headings the writer wrote from pieces heavy with markers', () => {
    let compared = 0
    let formulas = 0
    for (const pieces of inlineFormulaSamples(200)) {
      // Between two words: Org trims a heading's spaces.
      const title = `a ${writeInline(pieces)} b`
      if (UNIORG_MISREADS.test(title)) continue
      compared++
      formulas += inlineFormulaSpans(title).length
      expect(slips(title), JSON.stringify(title)).toEqual([])
    }
    expect(compared).toBeGreaterThan(100)
    expect(formulas).toBeGreaterThan(100)
  })

  it("reads as the same label in the file's reader and in the windows'", () => {
    const titles = [...INLINE_FORMULA_MEASURED.flat(), ...inlineFormulaSamples(200).map((pieces) => writeInline(pieces))]
    for (const title of titles) expect(flattenOrgLabel(title), JSON.stringify(title)).toBe(contentToPlainText(title))
    expect(flattenOrgLabel('Trip: {=​[[id:a][Flights]]+[[id:b][Hotel]]} so far')).toBe('Trip: {=Flights+Hotel} so far')
    // The leftmost wins: a link whose label holds a formula is one link, and a formula's links are its own.
    expect(flattenOrgLabel('[[id:a][we have {=[[id:b][Left]]*2} left]]')).toBe('we have {=Left*2} left')
    expect(flattenOrgLabel('*{=[[id:a][x]]*2}* and {=1 b')).toBe('{=x*2} and {=1 b')
  })
})
