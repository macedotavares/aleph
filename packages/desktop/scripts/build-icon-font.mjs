// Generate the shipped icon font: a subset of Material Symbols Rounded
// containing only the icons this app actually uses.
//
// WHY. The renderer used to pull the font from Google's CDN at runtime, so
// with no network EVERY icon rendered as its literal ligature name — the
// sidebar would read "library_books" in body text. In a local-first app that
// is a defect, not a nicety.
//
// WHY A SUBSET. The full variable font is 5,373,444 bytes to deliver 24 icons.
//
// WHY GOOGLE'S SUBSETTER RATHER THAN A LOCAL ONE. A local `pyftsubset` run was
// tried first and produced a plausible-looking 21,392-byte file with all four
// variable axes intact — and completely broken icons. Material Symbols does
// not address glyphs through classic ligature lookups; the mapping lives in a
// single-substitution lookup carrying ~2,592 rules, and `--no-layout-closure`
// (which is what keeps the output small) prunes exactly that lookup. The
// result subsets to 50 glyphs with ZERO substitution rules, so every icon
// still renders as its own name. Dropping the flag restores the rules and the
// size goes back to ~4.7 MB. Verified by comparing lookup tables, not assumed.
//
// Google's CSS API has an official `icon_names=` parameter that subsets
// server-side and keeps the substitution machinery intact. The result is
// downloaded once, here, and committed — the CDN is never touched at runtime.
//
// Usage:  node scripts/build-icon-font.mjs [--check]
//   (no args)  regenerate the font and the manifest (needs network)
//   --check    verify the manifest still covers every icon used in src/, and
//              exit 1 if not. No network and no toolchain, which is what lets
//              the drift test run anywhere.

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SRC = resolve(HERE, '../src')
const ASSET_DIR = resolve(HERE, '../src/assets/fonts')
const MANIFEST = resolve(ASSET_DIR, 'icons.manifest.json')
const SUBSET = resolve(ASSET_DIR, 'material-symbols-rounded-subset.woff2')

// The four-axis family, matching the axes outliner.css actually drives.
const AXES = 'opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200'

/** Every .ts/.tsx file under src/, excluding tests and assets. */
function sourceFiles(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const p = resolve(dir, entry)
    if (statSync(p).isDirectory()) {
      if (entry === 'assets') continue
      out.push(...sourceFiles(p))
    } else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) {
      out.push(p)
    }
  }
  return out
}

/**
 * Collect every icon ligature the app can render.
 *
 * Names are statically analysable — none is ever derived from user data or the
 * org file — but they appear in three shapes, and a regex that catches only
 * the first misses seven of them.
 */
export function collectIconNames() {
  const names = new Set()
  const add = v => {
    if (/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/.test(v)) names.add(v)
  }

  for (const file of sourceFiles(SRC)) {
    const text = readFileSync(file, 'utf8')

    // 1. Element text:  <span className="material-symbols-rounded">arrow_back</span>
    for (const m of text.matchAll(
      /className="[^"]*material-symbols-rounded[^"]*"\s*[^>]*>\s*([a-z][a-z0-9_]*)\s*</g,
    )) {
      add(m[1])
    }

    // 2. A ternary inside one:  {open ? 'left_panel_close' : 'left_panel_open'}
    for (const m of text.matchAll(
      /className="[^"]*material-symbols-rounded[^"]*"\s*[^>]*>\s*\{[^}]*\}/g,
    )) {
      for (const q of m[0].matchAll(/'([a-z][a-z0-9_]*)'/g)) add(q[1])
    }

    // 3. An icon map, whose values never appear inline.
    for (const m of text.matchAll(/_ICONS[^=]*=\s*\{([^}]*)\}/g)) {
      for (const q of m[1].matchAll(/:\s*'([a-z][a-z0-9_]*)'/g)) add(q[1])
    }
  }
  return [...names].sort()
}

function loadManifest() {
  if (!existsSync(MANIFEST)) return null
  return JSON.parse(readFileSync(MANIFEST, 'utf8'))
}

// --- drift check -----------------------------------------------------------

if (process.argv.includes('--check')) {
  const manifest = loadManifest()
  if (manifest === null) {
    console.error('icons.manifest.json is missing — run: node scripts/build-icon-font.mjs')
    process.exit(1)
  }
  const found = collectIconNames()
  const missing = found.filter(n => !manifest.icons.includes(n))
  if (missing.length > 0) {
    console.error(
      `Icon drift: ${missing.length} name(s) used in src/ are not in the shipped subset:\n  ` +
        missing.join('\n  ') +
        '\n\nRegenerate with: node scripts/build-icon-font.mjs',
    )
    process.exit(1)
  }
  console.log(`icon manifest OK — ${manifest.icons.length} glyphs, every use covered`)
  process.exit(0)
}

// --- regeneration ----------------------------------------------------------

mkdirSync(ASSET_DIR, { recursive: true })
const icons = collectIconNames()
console.log(`found ${icons.length} icon names in src/`)

const cssUrl =
  `https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:${AXES}` +
  `&icon_names=${icons.join(',')}`

// A modern user-agent is required, or the API serves a legacy TTF.
const css = await fetch(cssUrl, {
  headers: {
    'User-Agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0 Safari/537.36',
  },
}).then(r => {
  if (!r.ok) throw new Error(`font CSS request failed: ${r.status}`)
  return r.text()
})

const fontUrl = /url\((https:\/\/[^)]+)\)/.exec(css)?.[1]
if (fontUrl === undefined) {
  throw new Error(`could not find a font URL in the returned CSS:\n${css.slice(0, 400)}`)
}

const bytes = Buffer.from(await fetch(fontUrl).then(r => r.arrayBuffer()))
writeFileSync(SUBSET, bytes)

writeFileSync(
  MANIFEST,
  `${JSON.stringify(
    {
      icons,
      bytes: bytes.length,
      source: 'Material Symbols Rounded (Apache-2.0), subset via the Google Fonts icon_names API',
      axes: 'FILL 0..1, GRAD -50..200, opsz 20..48, wght 100..700',
    },
    null,
    2,
  )}\n`,
)
console.log(`wrote ${SUBSET} (${bytes.length.toLocaleString()} bytes) and the manifest`)
