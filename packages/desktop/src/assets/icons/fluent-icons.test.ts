import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CHECK, CHEVRON, GLOBE } from '@aleph/look/glyphs'
import { describe, expect, it } from 'vitest'
import { FLUENT_ICONS } from './fluent-icons.js'

// The module is generated from the manifest (`pnpm icons`). An edit to one
// without the other fails here.
const manifest = JSON.parse(readFileSync(resolve(import.meta.dirname, 'icons.manifest.json'), 'utf8')) as {
  icons: Record<string, Record<string, string[]>>
}

function shape(icons: Record<string, Record<string, Record<string, readonly string[]>>>) {
  return Object.fromEntries(
    Object.entries(icons).map(([name, sizes]) => [
      name,
      Object.fromEntries(Object.entries(sizes).map(([size, variants]) => [size, Object.keys(variants).sort()])),
    ]),
  )
}

describe('the Fluent icon set', () => {
  it('holds exactly the drawings the manifest names', () => {
    const want = Object.fromEntries(
      Object.entries(manifest.icons).map(([name, sizes]) => [
        name,
        Object.fromEntries(Object.entries(sizes).map(([size, variants]) => [size, [...variants].sort()])),
      ]),
    )
    expect(shape(FLUENT_ICONS as unknown as Record<string, Record<string, Record<string, readonly string[]>>>)).toEqual(want)
  })

  it('has path data in every drawing', () => {
    for (const sizes of Object.values(FLUENT_ICONS as unknown as Record<string, Record<string, Record<string, readonly string[]>>>)) {
      for (const variants of Object.values(sizes)) {
        for (const paths of Object.values(variants)) {
          expect(paths.length).toBeGreaterThan(0)
          for (const d of paths) expect(d).toMatch(/^[Mm]/)
        }
      }
    }
  })
})

describe('the drawings the look shares with the instance’s page', () => {
  it('are the app’s own', () => {
    expect([CHECK]).toEqual(FLUENT_ICONS.checkmark[12].regular)
    expect([GLOBE]).toEqual(FLUENT_ICONS.globe[16].regular)
    expect([CHEVRON]).toEqual(FLUENT_ICONS.chevron_right[12].regular)
  })
})
