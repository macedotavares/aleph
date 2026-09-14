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
//              exit 1 if not. It needs no network — which is what lets the
//              drift test run anywhere — and no tool beyond the TypeScript
//              compiler that already builds the app.

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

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
 * Every icon ligature one file can render.
 *
 * WHY AN AST AND NOT A REGEX. This was three hand-written regexes and it was
 * wrong twice, each time shipping an icon that rendered as its own literal
 * name in the interface — the sidebar read "LIBRARY_BOOK". The second break
 * was caused by repairing the first: widening the icon-map pattern to catch a
 * map called `ICONS` stopped it matching `SECTION_ICONS`, because `_` is a
 * word character and so there is no word boundary in front of it. A pattern
 * that has to enumerate the shapes of JSX keeps losing to JSX.
 *
 * The contract is structural instead: an icon is the text content of an
 * element carrying the `material-symbols-rounded` class. Literal text, a
 * ternary and an index into a const map are then all the same case, and the
 * collector never needs to know which one a call site used.
 *
 * The one thing it cannot see is a name arriving from outside the file — a
 * wrapper component taking the icon as a prop. `filesMissingIcons` is the
 * tripwire for exactly that refactor.
 */
export function iconNamesInFile(text, fileName) {
  return analyse(text, fileName).names
}

/**
 * The icon names in one file, and the icon elements that yielded none.
 *
 * The second half matters as much as the first. A file is only safe if EVERY
 * element carrying the class resolved to a name; counting the file as covered
 * because one of its icons was readable is how a wrapper component could slip
 * in beside working inline icons and take the rest of them dark.
 */
function analyse(text, fileName) {
  const names = new Set()
  const blind = []
  // Material Symbols names are lowercase and underscore-separated, and a good
  // number of them start with a digit — `3d_rotation`, `10k`, `1x_mobiledata`.
  // Requiring a leading letter drops those silently, which is the same failure
  // this whole file exists to prevent.
  const add = v => {
    if (/^[a-z0-9]+(_[a-z0-9]+)*$/.test(v)) names.add(v)
  }
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)

  // `as const`, `satisfies Record<…>` and plain parentheses all wrap the object
  // literal in another node. Each is ordinary in a typed icon map, and each
  // made the map invisible before this.
  const unwrap = node => {
    let n = node
    while (
      n !== undefined &&
      (ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isParenthesizedExpression(n))
    ) {
      n = n.expression
    }
    return n
  }

  // Const objects whose values are string literals, by name. An icon map's
  // values never appear inline, so resolving `ICONS[option]` back to one of
  // these is the only way to see them.
  const maps = new Map()
  const collectMaps = node => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer !== undefined &&
      ts.isObjectLiteralExpression(unwrap(node.initializer))
    ) {
      // Read nested groups too: an icon map is sometimes keyed by section and
      // then by state, and only the leaves are names.
      const values = []
      const gather = obj => {
        for (const prop of obj.properties) {
          if (!ts.isPropertyAssignment(prop)) continue
          const value = unwrap(prop.initializer)
          if (ts.isStringLiteralLike(value)) values.push(value.text)
          else if (ts.isObjectLiteralExpression(value)) gather(value)
        }
      }
      gather(unwrap(node.initializer))
      if (values.length > 0) maps.set(node.name.text, values)
    }
    ts.forEachChild(node, collectMaps)
  }
  collectMaps(sf)

  /** Every name an expression can evaluate to: literals, and map lookups. */
  const namesInExpression = node => {
    const out = []
    const walk = n => {
      if (ts.isStringLiteralLike(n)) out.push(n.text)
      else if (ts.isIdentifier(n) && maps.has(n.text)) out.push(...maps.get(n.text))
      ts.forEachChild(n, walk)
    }
    walk(node)
    return out
  }

  const isIconElement = opening =>
    opening.attributes.properties.some(
      attr =>
        ts.isJsxAttribute(attr) &&
        attr.name.getText() === 'className' &&
        attr.initializer !== undefined &&
        attr.initializer.getText().includes('material-symbols-rounded'),
    )

  const walk = node => {
    if (ts.isJsxElement(node) && isIconElement(node.openingElement)) {
      const before = names.size
      for (const child of node.children) {
        if (ts.isJsxText(child)) add(child.text.trim())
        else if (ts.isJsxExpression(child) && child.expression !== undefined) {
          for (const name of namesInExpression(child.expression)) add(name)
        }
      }
      if (names.size === before && !resolvesToKnownName(node, names)) {
        blind.push(sf.getLineAndCharacterOfPosition(node.getStart()).line + 1)
      }
    }
    ts.forEachChild(node, walk)
  }
  walk(sf)
  return { names, blind }
}

/**
 * Whether an element that added no NEW name nonetheless rendered a known one.
 *
 * Two call sites using the same icon are ordinary, and the second adds nothing
 * to the set. Without this they would read as unresolved and the guard would
 * cry wolf on every file that repeats an icon.
 */
function resolvesToKnownName(node, names) {
  for (const child of node.children) {
    if (ts.isJsxText(child) && names.has(child.text.trim())) return true
    if (ts.isJsxExpression(child) && child.expression !== undefined) {
      let hit = false
      const look = n => {
        if (ts.isStringLiteralLike(n) && names.has(n.text)) hit = true
        ts.forEachChild(n, look)
      }
      look(child.expression)
      if (hit) return true
    }
  }
  return false
}

/** Every icon ligature the app can render, across all of src/. */
export function collectIconNames() {
  const names = new Set()
  for (const file of sourceFiles(SRC)) {
    for (const name of iconNamesInFile(readFileSync(file, 'utf8'), file)) names.add(name)
  }
  return [...names].sort()
}

/**
 * Files that render the icon class but yield no icon name.
 *
 * Today every one of them addresses its icons inline, so this is empty. It
 * stops being empty the moment someone wraps the span in a component taking
 * the name as a prop: the name then lives in the caller, the collector goes
 * quiet, and the subset silently loses glyphs. Failing here turns that silent
 * regression into a build error that names the file to teach.
 */
export function filesMissingIcons() {
  const out = []
  for (const file of sourceFiles(SRC)) {
    const text = readFileSync(file, 'utf8')
    if (!text.includes('material-symbols-rounded')) continue
    const { blind } = analyse(text, file)
    if (blind.length > 0) out.push(`${file.slice(SRC.length + 1)}:${blind.join(',')}`)
  }
  return out
}

function loadManifest() {
  if (!existsSync(MANIFEST)) return null
  return JSON.parse(readFileSync(MANIFEST, 'utf8'))
}

// --- command line ----------------------------------------------------------

// Everything below runs only when this file is the process entry point. The
// drift test imports `iconNamesInFile` to pin the shapes the collector has to
// recognise, and an unguarded top-level fetch would make it unimportable.
// Compared through realpath on both sides: invoked via a symlink, argv[1] is
// the link and `import.meta.url` the target, and a plain string comparison
// makes the whole command a silent no-op that still exits 0.
const realOrSelf = p => {
  try {
    return realpathSync(p)
  } catch {
    return p
  }
}
const isEntryPoint =
  process.argv[1] !== undefined &&
  realOrSelf(resolve(process.argv[1])) === realOrSelf(fileURLToPath(import.meta.url))

if (isEntryPoint && process.argv.includes('--check')) {
  const manifest = loadManifest()
  if (manifest === null) {
    console.error('icons.manifest.json is missing — run: node scripts/build-icon-font.mjs')
    process.exit(1)
  }
  const blind = filesMissingIcons()
  if (blind.length > 0) {
    console.error(
      'These icon elements expose no name to the collector (file:line):\n  ' +
        blind.join('\n  ') +
        '\n\nA name reached them from outside the file, most likely a wrapper component\n' +
        'taking it as a prop. Teach iconNamesInFile() that shape, or the subset will\n' +
        'silently lose glyphs and they will render as their own names.',
    )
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

async function regenerate() {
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
}

if (isEntryPoint) {
  await regenerate()
}
