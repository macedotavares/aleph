// The body of a rule in a stylesheet read as text (the style tests: chrome-metrics,
// row-metrics, sidebar-metrics, corners, building-blocks; RB7 of the test audit). jsdom draws no layout, so a
// style test reads the rule a design-system line is written in.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect } from 'vitest'

const STYLES = resolve(import.meta.dirname, '../src/styles')
/** The look the app shares with the instance's page (packages/look). */
const LOOK = resolve(import.meta.dirname, '../../look/src')

/** `outline.css` (packages/look) and then `outliner.css`: a row at rest, then its states, in the order the app loads them. */
export const outlineSheets = (): string => [join(LOOK, 'outline.css'), join(STYLES, 'outliner.css')].map((f) => readFileSync(f, 'utf8')).join('\n')

/** The body of the first rule in `css` whose selector line starts with `selector`; `file` names the sheet in a failure. */
export function ruleIn(css: string, file: string, selector: string): string {
  const start = css.indexOf(`\n${selector} {`)
  expect(start, `${file} still declares ${selector}`).toBeGreaterThan(-1)
  return css.slice(start, css.indexOf('\n}', start))
}

/** Every file under `dir`, folder by folder. */
export function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesUnder(path) : [path]
  })
}

export interface CssRule {
  file: string
  /** On one line, its words separated by single spaces. */
  selector: string
  body: string
}

/** Every rule of the stylesheets in `dir` that `keep` names, sorted by file, comments off. At-rules are left out. */
export function cssRules(dir: string, keep: (file: string) => boolean = () => true): CssRule[] {
  const out: CssRule[] = []
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.css') && keep(f))
    .sort()) {
    const css = readFileSync(join(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = (m[1] ?? '').split(/\s+/).join(' ').trim()
      if (selector && !selector.startsWith('@')) out.push({ file, selector, body: m[2] ?? '' })
    }
  }
  return out
}

/** Every rule of the app's stylesheets that `keep` names, and of the look's `outline.css`. */
export const appRules = (keep: (file: string) => boolean = () => true): CssRule[] => [
  ...cssRules(LOOK, (f) => f === 'outline.css' && keep(f)),
  ...cssRules(STYLES, keep),
]
