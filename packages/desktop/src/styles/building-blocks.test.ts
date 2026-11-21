// A building block is drawn by its component, or this test fails.
//
// Miguel, 2026-11-21: "this isn't the first time i've detected incoherent
// instances of what should be the same UI component". Twenty-nine text fields
// drew their look through nine classes of their own, and each time a field
// was added it copied the nearest one. A convention didn't hold it. This does.
//
// `components/buttons/TextInput.tsx` draws every text field, and the "Text
// field" block of `primitives.css` is the one place its box is painted
// (design-system D136; docs/plans/frontend-pass.md). Two rules hold that:
//
//   1. No `<input>` is written by hand outside TextInput (a checkbox, radio,
//      range, colour, file or hidden input is not a text field). The one
//      `<textarea>` is a note drawn as text.
//   2. No stylesheet but primitives.css gives a field's class a box: a height,
//      an edge, a corner, a fill or a shadow. A caller's class sets layout
//      (position, margin, width, flex) and nothing of the look.
//
// Both allow-lists may SHRINK and never grow, and a dead entry fails.
//
// If you are here because the test failed: use `<TextInput>` (look, size,
// dense, search, floating) and move the look you wanted into a prop or into
// primitives.css. Adding to an allow-list is the wrong fix unless TextInput
// cannot draw the field, and then the component grows, not the list.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(process.cwd(), 'src')
const STYLES = join(ROOT, 'styles')

/** `file className` of a raw `<input>` that TextInput can't draw. Starts empty. */
const ALLOWED_RAW_INPUTS = new Set<string>([])

/** `file: selector` of a rule outside primitives.css that styles a field's box. Starts empty. */
const ALLOWED_FIELD_CSS = new Set<string>([])

/** The one `<textarea>`: a block's note, drawn as text in the row, with no box. */
const RAW_TEXTAREAS = new Set(['components/BlockNote.tsx'])

const NOT_TEXT = new Set(['checkbox', 'radio', 'range', 'color', 'file', 'hidden'])

const BOX_PROPS = ['height', 'min-height', 'border', 'border-color', 'border-width', 'border-radius', 'background', 'background-color', 'box-shadow']

const FIELD_BASE = ['input', 'input-box', 'input-box-control', 'input--bare', 'input--inline', 'input--word', 'input--large', 'input--dense', 'input--floating']

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

const sources = walk(ROOT)
  .filter((f) => f.endsWith('.tsx') && !/\.test\.tsx$/.test(f))
  .map((f) => ({ file: relative(ROOT, f), text: stripComments(readFileSync(f, 'utf8')) }))

/** Comments off (a `//` counts only at a line start or after whitespace, so a URL stays). */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')
}

/** The attributes of the tag opening at `from`, up to its closing `>` outside braces and quotes. */
function attributesAt(text: string, from: number): string {
  let depth = 0
  let quote = ''
  for (let i = from; i < text.length; i++) {
    const ch = text[i]!
    if (quote) {
      if (ch === '\\') i++
      else if (ch === quote) quote = ''
    } else if (ch === '"' || ch === "'" || (depth > 0 && ch === '`')) quote = ch
    else if (ch === '{') depth++
    else if (ch === '}') depth--
    else if (ch === '>' && depth === 0) return text.slice(from, i)
  }
  return text.slice(from)
}

function tagsOf(text: string, name: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(new RegExp(`<${name}(?=[\\s/])`, 'g'))) out.push(attributesAt(text, m.index! + m[0].length))
  return out
}

function literal(attrs: string, prop: string): string | null {
  const m = new RegExp(`(?:^|\\s)${prop}=(?:"([^"]*)"|\\{'([^']*)'\\})`).exec(attrs)
  return m ? (m[1] ?? m[2] ?? '') : null
}

function rawInputs(): { file: string; className: string; type: string | null }[] {
  const out: { file: string; className: string; type: string | null }[] = []
  for (const { file, text } of sources) {
    if (file === 'components/buttons/TextInput.tsx') continue
    for (const attrs of tagsOf(text, 'input')) {
      out.push({ file, className: literal(attrs, 'className') ?? '{expression}', type: literal(attrs, 'type') })
    }
  }
  return out
}

/** The classes a TextInput is given, plus the field's own. */
function fieldClasses(): Set<string> {
  const out = new Set(FIELD_BASE)
  for (const { text } of sources) {
    for (const attrs of tagsOf(text, 'TextInput')) {
      for (const prop of ['className', 'boxClassName']) {
        for (const token of (literal(attrs, prop) ?? '').split(/\s+/)) if (token) out.add(token)
        // A class built in an expression: its quoted words, the template's literal parts.
        const expr = new RegExp(`${prop}=\\{([^}]*(?:\\{[^}]*\\}[^}]*)*)\\}`).exec(attrs)?.[1]
        if (expr) for (const m of expr.matchAll(/[\w-]+(?:[\w -]*)/g)) for (const token of m[0].split(/\s+/)) if (/^[a-z][\w-]*$/.test(token)) out.add(token)
      }
    }
  }
  return out
}

/** Split at the top level only: commas and combinators inside `:not(…)` stay. */
function splitTop(text: string, separators: RegExp): string[] {
  const parts: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of text) {
    if (ch === '(' || ch === '[') depth++
    if (ch === ')' || ch === ']') depth--
    if (depth === 0 && separators.test(ch)) {
      parts.push(cur)
      cur = ''
    } else cur += ch
  }
  parts.push(cur)
  return parts.filter((p) => p.trim() !== '')
}

function boxRules(classes: Set<string>): string[] {
  const found: string[] = []
  for (const file of readdirSync(STYLES).filter((f) => f.endsWith('.css') && f !== 'primitives.css' && f !== 'tokens.css').sort()) {
    const css = readFileSync(join(STYLES, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = m[1]!.split(/\s+/).join(' ').trim()
      if (!selector || selector.startsWith('@')) continue
      const declared = BOX_PROPS.filter((p) => new RegExp(`(^|;|\\s)${p}\\s*:`).test(m[2]!))
      if (declared.length === 0) continue
      for (const part of splitTop(selector, /,/)) {
        const last = splitTop(part.trim(), /[\s>+~]/).pop() ?? ''
        const compound = last.replace(/::?[\w-]+(\([^)]*\))?/g, '')
        const hit = [...compound.matchAll(/\.([\w-]+)/g)].some((c) => classes.has(c[1]!))
        if (hit) found.push(`${file}: ${selector}`)
      }
    }
  }
  return [...new Set(found)]
}

describe('a text field is drawn by TextInput', () => {
  it('no text field is drawn by hand', () => {
    const unexpected = rawInputs()
      .filter((i) => !(i.type !== null && NOT_TEXT.has(i.type)))
      .filter((i) => !ALLOWED_RAW_INPUTS.has(`${i.file} ${i.className}`))
      .map((i) => `${i.file}: <input className="${i.className}">`)
    expect(
      unexpected,
      'A text field is drawn by hand. Use `<TextInput>` (components/buttons/TextInput.tsx): look, size, dense, ' +
        'search, floating. Adding to ALLOWED_RAW_INPUTS is the wrong fix unless TextInput cannot draw it.',
    ).toEqual([])
  })

  it('the one textarea is the note', () => {
    const files = sources.filter((s) => tagsOf(s.text, 'textarea').length > 0).map((s) => s.file)
    expect(files.filter((f) => !RAW_TEXTAREAS.has(f)), 'A textarea is drawn by hand: it is a text field. Use TextInput, or name it in RAW_TEXTAREAS with the reason.').toEqual([])
  })

  it('the raw-input allow-list has no dead entries', () => {
    const present = new Set(rawInputs().map((i) => `${i.file} ${i.className}`))
    expect([...ALLOWED_RAW_INPUTS].filter((k) => !present.has(k)), 'ALLOWED_RAW_INPUTS names an input that is gone: delete the entry').toEqual([])
  })

  it('no stylesheet styles a text field\'s box outside primitives.css', () => {
    const unexpected = boxRules(fieldClasses()).filter((r) => !ALLOWED_FIELD_CSS.has(r))
    expect(
      unexpected,
      'A field\'s look lives in primitives.css, once. Use a TextInput prop; a caller\'s class may set layout ' +
        '(position, margin, width, flex) and nothing of its look.',
    ).toEqual([])
  })

  it('the stylesheet allow-list has no dead entries', () => {
    const found = new Set(boxRules(fieldClasses()))
    expect([...ALLOWED_FIELD_CSS].filter((r) => !found.has(r)), 'ALLOWED_FIELD_CSS names a rule that no longer styles a field: delete the entry').toEqual([])
  })

  it('primitives.css paints the field', () => {
    const css = readFileSync(join(STYLES, 'primitives.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const block = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1]!.split(',').some((s) => s.trim() === '.input'))?.[2] ?? ''
    for (const prop of ['height', 'border', 'border-radius', 'background-color']) {
      expect(block, `the .input rule must declare ${prop}`).toMatch(new RegExp(`(^|;|\\s)${prop}\\s*:`))
    }
  })
})
