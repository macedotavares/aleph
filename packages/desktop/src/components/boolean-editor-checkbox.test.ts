// The boolean property editor (backlog #1715) is the shared checkbox,
// `TaskCheckbox`, whose box is painted from `--accent` (D23). A native
// `<input type="checkbox">` paints the system's accent, which read light blue.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cssRules } from '../../test-support/css-rule.js'

const here = import.meta.dirname
const source = readFileSync(join(here, 'PropertyValueOutlineItem.tsx'), 'utf8')

describe('boolean property editor checkbox', () => {
  it('is TaskCheckbox, never a native checkbox', () => {
    expect(source).not.toMatch(/type=["']checkbox["']/)
    expect(source).toMatch(/<TaskCheckbox[^>]*className="typed-editor-boolean-check"/)
  })

  it('takes its colour from the accent token through .task-checkbox', () => {
    const rules = cssRules(join(here, '..', 'styles'))
    const done = rules.filter((r) => r.selector.trim() === '.task-checkbox.is-done')
    expect(done.some((r) => /background:\s*var\(--accent\)/.test(r.body) && /border-color:\s*var\(--accent\)/.test(r.body))).toBe(true)
    const own = rules.filter((r) => r.selector.includes('.typed-editor-boolean-check'))
    expect(own.length).toBeGreaterThan(0)
    for (const r of own) expect(r.body).not.toMatch(/(^|[;\s])(background|border|border-color|color|accent-color)\s*:/)
    expect(rules.some((r) => r.selector.includes('.typed-editor-boolean') && r.selector.includes('input'))).toBe(false)
  })
})
