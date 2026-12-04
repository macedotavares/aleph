// The body of a rule in a stylesheet read as text (the style tests: chrome-metrics,
// row-metrics, sidebar-metrics; RB7 of the test audit). jsdom draws no layout, so a
// style test reads the rule a design-system line is written in.

import { expect } from 'vitest'

/** The body of the first rule in `css` whose selector line starts with `selector`; `file` names the sheet in a failure. */
export function ruleIn(css: string, file: string, selector: string): string {
  const start = css.indexOf(`\n${selector} {`)
  expect(start, `${file} still declares ${selector}`).toBeGreaterThan(-1)
  return css.slice(start, css.indexOf('\n}', start))
}
