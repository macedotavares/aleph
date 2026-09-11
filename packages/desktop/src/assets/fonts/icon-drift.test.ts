// Guard against the shipped icon font falling behind the source.
//
// Icons are addressed by ligature, so a missing glyph does not render a blank
// box — it renders the literal name. Adding `<span
// className="material-symbols-rounded">bolt</span>` without regenerating the
// subset would put the word "bolt" in the UI. That is exactly the class of
// defect that is easy to miss in review and obvious to a user, so it fails
// here instead.

import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

const PKG = resolve(import.meta.dirname, '../../..')
const SCRIPT = resolve(PKG, 'scripts/build-icon-font.mjs')
const MANIFEST = resolve(PKG, 'src/assets/fonts/icons.manifest.json')
const FONT = resolve(PKG, 'src/assets/fonts/material-symbols-rounded-subset.woff2')

describe('icon font', () => {
  it('ships a subset and a manifest', () => {
    expect(existsSync(FONT), 'the subset woff2 is committed').toBe(true)
    expect(existsSync(MANIFEST), 'the manifest is committed').toBe(true)
  })

  it('covers every icon name used in the source', () => {
    // The check mode needs no network and no font toolchain, so this runs
    // anywhere. Regeneration is the only part that needs either.
    const out = execFileSync('node', [SCRIPT, '--check'], { encoding: 'utf8' })
    expect(out).toContain('icon manifest OK')
  })

  it('is a subset, not the whole 5.4 MB font', () => {
    const bytes = statSync(FONT).size
    expect(bytes).toBeGreaterThan(5_000)
    expect(bytes).toBeLessThan(200_000)
    const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as {
      icons: string[]
      bytes: number
    }
    expect(manifest.bytes).toBe(bytes)
    expect(manifest.icons.length).toBeGreaterThan(10)
  })
})
