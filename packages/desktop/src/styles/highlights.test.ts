// Every highlight's rule names the element its ranges lie in, or this test fails.
//
// `CSS.highlights` paints ranges of text through `::highlight(<name>)` rules:
// the other members' selections in a shared node (`SharedMarks.tsx`) and a code
// block's colours (`lib/code-highlight.ts`). A rule with nothing before
// `::highlight` applies to every element, and Chromium then works out that
// highlight's style for every element a style pass restyles, on every page,
// whether a range is drawn or not. The shared tints' eleven rules written so
// nearly doubled the work of each pass, and an Enter on a page of 100,000 rows
// answered about 90 ms later than on main (measured 2027-01-02). The code
// colours' eight rules, written so on main, made up more than half of the
// elements each pass restyled there. A rule that names the element holding
// its ranges costs nothing anywhere else, and the text under that element
// takes the highlight's style from it.
//
// If you are here because the test failed: put the attribute or class of the
// element that holds the ranges before `::highlight`, as `[data-shared]` does
// for the tints.

import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cssRules } from '../../test-support/css-rule.js'

const STYLES = resolve(process.cwd(), 'src/styles')

/** Each `::highlight(<name>)` in the stylesheets, with what stands before it in its selector. */
function highlights(): Array<{ file: string; name: string; before: string }> {
  return cssRules(STYLES).flatMap(({ file, selector }) =>
    selector.split(',').flatMap((part) => {
      const m = /^(.*?)::highlight\(([\w-]+)\)/.exec(part.trim())
      return m === null ? [] : [{ file, name: m[2] ?? '', before: (m[1] ?? '').trim() }]
    }),
  )
}

/** Before `::highlight`, nothing or a selector that every element matches. */
const everyElement = (before: string) => before === '' || /^(?:\*|:root|html|body|:where\(\*\))$/.test(before)

/** The rules of the highlights named `prefix…` that name anything but `element`. */
const elsewhere = (prefix: string, element: string) =>
  highlights()
    .filter((h) => h.name.startsWith(prefix) && h.before !== element)
    .map((h) => `${h.file}: ${h.before}::highlight(${h.name})`)

describe('every highlight names the element its ranges lie in', () => {
  it('the stylesheets hold the highlights this test reads', () => {
    const names = highlights().map((h) => h.name)
    expect(names.filter((name) => name.startsWith('shared-'))).toHaveLength(11)
    expect(names.filter((name) => name.startsWith('code-'))).toHaveLength(8)
  })

  it('no highlight applies to every element', () => {
    const wide = highlights()
      .filter((h) => everyElement(h.before))
      .map((h) => `${h.file}: ::highlight(${h.name})`)
    expect(wide, 'Name the element that holds the ranges before `::highlight`, as `[data-shared]::highlight(shared-purple)` does.').toEqual([])
  })

  it('the other members’ selections are drawn in an editor bound to its node’s copy, the element `useSharedText` marks', () => {
    expect(elsewhere('shared-', '[data-shared]')).toEqual([])
  })

  it('a code block’s colours are drawn in its editor, a row’s or a page title’s, the element that carries `data-code`', () => {
    expect(elsewhere('code-', '[data-code]')).toEqual([])
  })
})
