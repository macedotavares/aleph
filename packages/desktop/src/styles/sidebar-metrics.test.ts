// Sidebar rows keep one height, whatever is sitting in them.
//
// The Calendar row carries a "Go to Today" button that is only rendered when
// it has somewhere to go — it disappears once you are already on today. Its
// padding made its box taller than the row's icon, so the row stood 4px above
// every other item exactly while the button was showing, and visibly shrank
// to match them the moment it went away. Read from the outside that looks
// like the row shrinking when you select it.
//
// The button's box is taken out of the row by a negative margin, so it still
// draws its hover chip but no longer decides how tall the row is. Since the
// frontend pass's part 4 (2026-11-22) it is a small ghost `<Button>`, 20px
// square from `.btn--small` in primitives.css: this holds that box, less its
// two margins, inside the row's icon. Grow the button without its margin and
// the row starts moving again.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const CSS = readFileSync(resolve(import.meta.dirname, 'outliner.css'), 'utf8')
const PRIMITIVES = readFileSync(resolve(import.meta.dirname, 'primitives.css'), 'utf8')
const TOKENS = readFileSync(resolve(import.meta.dirname, 'tokens.css'), 'utf8')

/** The body of the first rule in `css` whose selector line starts with `selector`. */
function ruleIn(css: string, file: string, selector: string): string {
  const start = css.indexOf(`\n${selector} {`)
  expect(start, `${file} still declares ${selector}`).toBeGreaterThan(-1)
  return css.slice(start, css.indexOf('\n}', start))
}

const rule = (selector: string) => ruleIn(CSS, 'outliner.css', selector)

/** The sidebar icon's size at the default type scale: `--icon-md: calc(17px * …)`. */
function iconPx(): number {
  const match = /--icon-md:\s*calc\((\d+(?:\.\d+)?)px/.exec(TOKENS)
  expect(match, '--icon-md is a px size times the type scale').not.toBeNull()
  return Number(match?.[1])
}

/** The first number in a declaration, e.g. `padding: 2px 4px` → 2. */
function firstLength(body: string, property: string): number {
  const match = new RegExp(`${property}:\\s*(-?\\d+(?:\\.\\d+)?)px`).exec(body)
  expect(match, `${property} is declared in px`).not.toBeNull()
  return Number(match?.[1])
}

describe('sidebar row metrics', () => {
  const action = rule('.btn.sidebar-item-action')
  const small = ruleIn(PRIMITIVES, 'primitives.css', '.btn--small')

  it('takes the action button\'s box out of the row\'s height', () => {
    const height = firstLength(small, 'height')
    const margin = firstLength(action, 'margin-block')
    // 20px square, 2px taken back above and below: it stands 16px in the row, inside the icon.
    expect(margin).toBeLessThan(0)
    expect(height + 2 * margin).toBeLessThanOrEqual(iconPx())
  })

  it('keeps the button\'s box, so the hover chip still has a body', () => {
    // Shrinking the button to the icon would also fix the height and lose the affordance.
    expect(firstLength(small, 'height')).toBeGreaterThan(iconPx())
  })

  it('gives every sidebar row the same padding, so only content can differ', () => {
    expect(rule('.sidebar-item')).toMatch(/padding:\s*7px\s+10px/)
  })

  it('does not let the active state change the box', () => {
    // The active rule is a colour change. Anything that alters size here would
    // move the row on selection, which is the defect this file exists for.
    const active = rule('.sidebar-item--active')
    expect(active).not.toMatch(/padding|margin|height|border-width|font-size/)
  })
})
