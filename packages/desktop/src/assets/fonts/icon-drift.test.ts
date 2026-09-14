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
// @ts-expect-error -- a build script, deliberately plain JS with no type declarations
import { iconNamesInFile } from '../../../scripts/build-icon-font.mjs'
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
    // The check mode needs no network, so this runs anywhere. Regeneration is
    // the only part that does.
    const out = execFileSync('node', [SCRIPT, '--check'], { encoding: 'utf8' })
    expect(out).toContain('icon manifest OK')
  })

  // The collector shipped two silent regressions, both from reading JSX with a
  // regex: first it saw only inline names, then repairing one icon map stopped
  // it matching the other. Each put a literal word like "LIBRARY_BOOK" in the
  // sidebar. These pin the shapes rather than today's icon list, so the guard
  // survives the icons themselves changing.
  describe('recognises every way an icon is addressed', () => {
    const names = (src: string): string[] =>
      [...(iconNamesInFile(src, 'probe.tsx') as Set<string>)].sort()

    it('reads an inline name', () => {
      expect(names('<span className="material-symbols-rounded">search</span>')).toEqual(['search'])
    })

    it('reads both branches of a ternary', () => {
      const src =
        '<span className="material-symbols-rounded">' +
        "{open ? 'left_panel_close' : 'left_panel_open'}</span>"
      expect(names(src)).toEqual(['left_panel_close', 'left_panel_open'])
    })

    it('follows an index into a map whose name carries a prefix', () => {
      const src = [
        "const SECTION_ICONS: Record<Section, string> = { library: 'library_books', graph: 'hub' }",
        'const Icon = () => <span className="material-symbols-rounded">{SECTION_ICONS[s]}</span>',
      ].join('\n')
      expect(names(src)).toEqual(['hub', 'library_books'])
    })

    it('follows an index into a map named exactly ICONS', () => {
      const src = [
        "const ICONS: Record<Pref, string> = { system: 'contrast', dark: 'dark_mode' }",
        'const Icon = () => <span className="material-symbols-rounded">{ICONS[option]}</span>',
      ].join('\n')
      expect(names(src)).toEqual(['contrast', 'dark_mode'])
    })

    it('reads a name under extra classes and attributes', () => {
      const src =
        '<span aria-hidden className="material-symbols-rounded app-menu-icon" style={s}>check</span>'
      expect(names(src)).toEqual(['check'])
    })

    it('ignores text that is not inside an icon element', () => {
      expect(names('<span className="breadcrumb">calendar_today</span>')).toEqual([])
    })

    it('sees through `as const` and `satisfies` on a map', () => {
      // Both are ordinary on a typed icon map and both wrap the object literal
      // in another node, which hid the map entirely.
      const asConst = [
        "const ICONS = { a: 'search' } as const",
        'const I = () => <span className="material-symbols-rounded">{ICONS[k]}</span>',
      ].join('\n')
      const satisfies = [
        "const ICONS = { a: 'sell' } satisfies Record<string, string>",
        'const I = () => <span className="material-symbols-rounded">{ICONS[k]}</span>',
      ].join('\n')
      expect(names(asConst)).toEqual(['search'])
      expect(names(satisfies)).toEqual(['sell'])
    })

    it('reaches names nested a level down in a map', () => {
      const src = [
        "const ICONS = { calendar: { open: 'today' } }",
        'const I = () => <span className="material-symbols-rounded">{ICONS[a][b]}</span>',
      ].join('\n')
      expect(names(src)).toEqual(['today'])
    })

    it('accepts the icon names that start with a digit', () => {
      // 3d_rotation, 10k and 1x_mobiledata are real Material Symbols. A filter
      // demanding a leading letter drops them without a word.
      expect(names('<span className="material-symbols-rounded">3d_rotation</span>')).toEqual([
        '3d_rotation',
      ])
      expect(names('<span className="material-symbols-rounded">10k</span>')).toEqual(['10k'])
    })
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
