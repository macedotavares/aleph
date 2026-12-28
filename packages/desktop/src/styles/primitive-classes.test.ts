// Every class a design-system primitive writes has a rule in the stylesheets.
//
// The primitives' own tests (Button, TextInput, ProgressBar) hold the classes
// each prop adds to the markup, and `building-blocks.test.ts` holds who may
// paint a primitive's box. Neither reads the other half of the contract: a
// class the component writes and no stylesheet draws. A rule renamed in a
// stylesheet alone left those tests passing with the primitive unstyled
// (docs/test-audit.md, RA18).
//
// The classes are read from each component's source: its quoted words that
// start with the primitive's stem, and each `<stem>--${prop}` family
// expanded with the values the prop's own type lists. A class that is a hook
// for a caller or a state set from outside is named in NO_RULE with the
// reason; the list may shrink and never grow, and a dead entry fails.

import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(process.cwd(), 'src')
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8')

const SHEETS = ['styles/primitives.css', 'styles/global.css', 'styles/outliner.css', '../../look/src/outline.css', '../../look/src/tokens.css'].map((f) =>
  read(f).replace(/\/\*[\s\S]*?\*\//g, ''),
)
const SHEET_TEXT = SHEETS.join('\n')

/** Each primitive's component file, with the stems its classes start with. */
const PRIMITIVES: ReadonlyArray<{ file: string; stems: readonly string[] }> = [
  { file: 'components/buttons/Button.tsx', stems: ['btn'] },
  { file: 'components/buttons/TextInput.tsx', stems: ['input'] },
  { file: 'components/buttons/Select.tsx', stems: ['select'] },
  { file: 'components/buttons/Switch.tsx', stems: ['switch'] },
  { file: 'components/buttons/SegmentedControl.tsx', stems: ['segmented'] },
  { file: 'components/buttons/DashedAddButton.tsx', stems: ['dashed-add-button'] },
  { file: 'components/buttons/RemoveButton.tsx', stems: ['remove-button'] },
  { file: 'components/EmptyState.tsx', stems: ['empty-state'] },
  { file: 'components/ProgressBar.tsx', stems: ['progress-bar'] },
]

/** `file: class` of a class a primitive writes that no rule draws, with why. Starts empty. */
const NO_RULE = new Map<string, string>([])

const CLASS_WORD = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:--[a-z0-9]+(?:-[a-z0-9]+)*)?$/

/** The values a prop's type lists, `variant?: 'a' | 'b'`, minus those the source compares against as its default. */
function propValues(source: string, prop: string): string[] {
  const line = new RegExp(`\\b${prop}\\??:\\s*((?:'[^']+'\\s*\\|?\\s*)+)`).exec(source)
  if (line === null) throw new Error(`no union type found for the prop "${prop}"`)
  const values = Array.from((line[1] ?? '').matchAll(/'([^']+)'/g), (m) => m[1] ?? '')
  return values.filter((v) => !source.includes(`!== '${v}'`))
}

/** The classes a component's source writes. */
function classesWritten(source: string, stems: readonly string[]): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const out = new Set<string>()
  const startsWithStem = (word: string) => stems.some((s) => word === s || word.startsWith(`${s}-`))
  for (const [, single, double, template] of code.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`/g)) {
    const text = single ?? double ?? template ?? ''
    // A template's pieces are cut at each `${…}`; a word ending in `--` before one is a family.
    const pieces = text.split(/\$\{([^}]*)\}/)
    for (let i = 0; i < pieces.length; i += 2) {
      const words = (pieces[i] ?? '').split(/\s+/).filter((w) => w !== '')
      const expr = pieces[i + 1]
      for (const [at, word] of words.entries()) {
        if (expr !== undefined && at === words.length - 1 && word.endsWith('--')) {
          if (!startsWithStem(word.slice(0, -2))) continue
          for (const value of propValues(code, expr.trim())) out.add(`${word}${value}`)
        } else if (CLASS_WORD.test(word) && startsWithStem(word)) out.add(word)
      }
    }
  }
  return [...out].sort()
}

const hasRule = (cls: string) => new RegExp(`\\.${cls}(?![\\w-])`).test(SHEET_TEXT)

describe('the classes a design-system primitive writes', () => {
  it('are found in every primitive, each writing at least one', () => {
    const writing = PRIMITIVES.filter(({ file, stems }) => classesWritten(read(file), stems).length === 0)
    expect(writing.map((p) => p.file)).toEqual([])
  })

  it('reads the Button’s variants and sizes from its props, and the TextInput’s looks as written', () => {
    const button = classesWritten(read('components/buttons/Button.tsx'), ['btn'])
    expect(button).toEqual(
      expect.arrayContaining(['btn', 'btn--primary', 'btn--ghost', 'btn--danger', 'btn--text', 'btn--small', 'btn--chrome', 'btn--icon', 'btn--round']),
    )
    expect(button).not.toContain('btn--default')
    expect(button).not.toContain('btn--regular')
    const input = classesWritten(read('components/buttons/TextInput.tsx'), ['input'])
    expect(input).toEqual(
      expect.arrayContaining([
        'input',
        'input--bare',
        'input--inline',
        'input--word',
        'input--large',
        'input--dense',
        'input--floating',
        'input-box',
        'input-clear',
      ]),
    )
  })

  for (const { file, stems } of PRIMITIVES) {
    it(`${file} has a rule in the stylesheets for each class it writes`, () => {
      const missing = classesWritten(read(file), stems).filter((cls) => !hasRule(cls) && !NO_RULE.has(`${file}: ${cls}`))
      expect(missing).toEqual([])
    })
  }

  it('keeps no entry in NO_RULE for a class that has a rule, or that no primitive writes', () => {
    const dead = [...NO_RULE.keys()].filter((key) => {
      const [file = '', cls = ''] = key.split(': ')
      const primitive = PRIMITIVES.find((p) => p.file === file)
      return primitive === undefined || !classesWritten(read(file), primitive.stems).includes(cls) || hasRule(cls)
    })
    expect(dead).toEqual([])
  })
})
