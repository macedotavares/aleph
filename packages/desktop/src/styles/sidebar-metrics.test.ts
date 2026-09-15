// Sidebar rows keep one height, whatever is sitting in them.
//
// The Calendar row carries a "Go to Today" button that is only rendered when
// it has somewhere to go — it disappears once you are already on today. Its
// padding made its box taller than the row's icon, so the row stood 4px above
// every other item exactly while the button was showing, and visibly shrank
// to match them the moment it went away. Read from the outside that looks
// like the row shrinking when you select it.
//
// The button's vertical padding is now cancelled by an equal negative margin,
// so it still draws its hover chip but no longer decides how tall the row is.
// This holds those two numbers together: raise the padding without raising the
// margin and the row starts moving again.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const CSS = readFileSync(resolve(import.meta.dirname, 'outliner.css'), 'utf8')

/** The body of the first rule whose selector line starts with `selector`. */
function rule(selector: string): string {
  const start = CSS.indexOf(`\n${selector} {`)
  expect(start, `outliner.css still declares ${selector}`).toBeGreaterThan(-1)
  return CSS.slice(start, CSS.indexOf('\n}', start))
}

/** The first number in a declaration, e.g. `padding: 2px 4px` → 2. */
function firstLength(body: string, property: string): number {
  const match = new RegExp(`${property}:\\s*(-?\\d+(?:\\.\\d+)?)px`).exec(body)
  expect(match, `${property} is declared in px`).not.toBeNull()
  return Number(match?.[1])
}

describe('sidebar row metrics', () => {
  const action = rule('.sidebar-item-action')

  it('cancels the action button\'s vertical padding out of the row', () => {
    const padding = firstLength(action, 'padding')
    const margin = firstLength(action, 'margin-block')
    expect(margin).toBe(-padding)
  })

  it('keeps the padding, so the hover chip still has a body', () => {
    // Deleting the padding would also fix the height and lose the affordance.
    expect(firstLength(action, 'padding')).toBeGreaterThan(0)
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
