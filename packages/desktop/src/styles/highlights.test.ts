// Every highlight's rule names the element its ranges lie in, or this test fails.
//
// `CSS.highlights` paints ranges of text through `::highlight(<name>)` rules:
// the other members' selections in a shared node (`SharedMarks.tsx`) and a code
// block's colours (`lib/code-highlight.ts`). A rule with nothing before
// `::highlight` applies to every element, and Chromium then works out that
// highlight's style for every element a style pass restyles, on every page,
// whether a range is drawn or not. The shared tints' eleven rules written so
// nearly doubled the work of each pass, and an Enter on a page of 100,000 rows
// answered about 90 ms later than on main (measured 2027-01-02). A rule that
// names the element holding its ranges costs nothing anywhere else, and the
// text under that element takes the highlight's style from it.
//
// UNSCOPED lists the highlights main wrote with nothing before them before
// this test. It may shrink and never grow, and a dead entry fails.
//
// If you are here because the test failed: put the attribute or class of the
// element that holds the ranges before `::highlight`, as `[data-shared]` does
// for the tints.

import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cssRules } from '../../test-support/css-rule.js'

const STYLES = resolve(process.cwd(), 'src/styles')

/** Highlight names whose rules still apply to every element. */
const UNSCOPED = new Set(['code-keyword', 'code-string', 'code-number', 'code-comment', 'code-title', 'code-type', 'code-attr', 'code-meta'])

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

describe('every highlight names the element its ranges lie in', () => {
  it('the stylesheets hold the highlights this test reads', () => {
    const names = new Set(highlights().map((h) => h.name))
    expect(names.has('shared-purple')).toBe(true)
    expect(names.has('code-keyword')).toBe(true)
  })

  it('no highlight applies to every element, past the ones UNSCOPED lists', () => {
    const wide = highlights()
      .filter((h) => everyElement(h.before) && !UNSCOPED.has(h.name))
      .map((h) => `${h.file}: ::highlight(${h.name})`)
    expect(wide, 'Name the element that holds the ranges before `::highlight`, as `[data-shared]::highlight(shared-purple)` does.').toEqual([])
  })

  it('UNSCOPED names only highlights that still apply to every element', () => {
    const wide = new Set(
      highlights()
        .filter((h) => everyElement(h.before))
        .map((h) => h.name),
    )
    expect(
      [...UNSCOPED].filter((name) => !wide.has(name)),
      'A scoped or removed highlight leaves UNSCOPED.',
    ).toEqual([])
  })

  it('the other members’ selections are drawn in an editor bound to its node’s copy, the element `useSharedText` marks', () => {
    const tints = highlights().filter((h) => h.name.startsWith('shared-'))
    expect(tints.length).toBe(11)
    expect(tints.filter((h) => h.before !== '[data-shared]').map((h) => `${h.file}: ${h.before}::highlight(${h.name})`)).toEqual([])
  })
})
