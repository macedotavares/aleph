// What `pnpm repo-map` is made of (docs/plans/ch2-readmes-and-repo-map.md): the
// exported symbols of each area, ranked by the number of source files that
// import them, through barrels too. It reads syntax with the TypeScript
// compiler and runs no type checker, so it takes a few seconds and the same
// text always gives the same map. Source text in, map text out: the command
// that reads the repository is `repo-map.ts`, the test is `repo-map.test.ts`.
import path from 'node:path'
import ts from 'typescript'

export interface SourceFile {
  path: string
  text: string
}

export type Kind = 'function' | 'class' | 'const' | 'type' | 'interface' | 'enum'

export interface Ranked {
  name: string
  kind: Kind
  file: string
  refs: number
}

/** The areas, in the order the map shows them, with how many symbols each shows. */
export const AREAS: ReadonlyArray<{ prefix: string; top: number }> = [
  { prefix: 'packages/shared', top: 50 },
  { prefix: 'packages/look', top: 10 },
  { prefix: 'packages/org', top: 40 },
  { prefix: 'packages/identity', top: 25 },
  { prefix: 'packages/api', top: 15 },
  { prefix: 'packages/relay', top: 15 },
  { prefix: 'packages/embeddings', top: 15 },
  { prefix: 'packages/export', top: 10 },
  { prefix: 'packages/desktop/electron/main', top: 60 },
  { prefix: 'packages/desktop/src', top: 60 },
]

export const LINE_LIMIT = 140

const inArea = (file: string, prefix: string): boolean => file.startsWith(`${prefix}/`)

/** Specs, tests and their helpers, as `find-similar.ts` reads them: they declare no symbol and give no reference. */
export function isTestPath(file: string): boolean {
  return /\.(test|spec)\.tsx?$/.test(file) || /\/(e2e|test|test-support|audit)\//.test(file) || /\/test-[^/]*$/.test(file)
}

/**
 * Each `@aleph/…` specifier a package's manifest exports, and the source file it
 * names: `"./clock": "./src/clock.ts"` in shared's makes `@aleph/shared/clock` that
 * file. A manifest that can't be read, and an export of a file that isn't code
 * (a stylesheet), add nothing.
 */
export function packageExports(manifests: SourceFile[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of manifests) {
    let manifest: { name?: unknown; exports?: unknown }
    try {
      manifest = JSON.parse(m.text) as { name?: unknown; exports?: unknown }
    } catch {
      continue
    }
    if (typeof manifest.name !== 'string' || !manifest.name.startsWith('@aleph/')) continue
    const exports = typeof manifest.exports === 'string' ? { '.': manifest.exports } : manifest.exports
    if (exports === null || typeof exports !== 'object') continue
    for (const [key, target] of Object.entries(exports)) {
      if (typeof target !== 'string' || !/\.tsx?$/.test(target)) continue
      const spec = key === '.' ? manifest.name : `${manifest.name}/${key.replace(/^\.\//, '')}`
      out.set(spec, path.posix.join(path.posix.dirname(m.path), target))
    }
  }
  return out
}

/**
 * The file a specifier names, or null. A relative one drops the `.js` a source file
 * writes and tries `.ts`, `.tsx` and a folder's index. `@aleph/…` is the file its
 * package's manifest exports under that name (`exported`, from `packageExports`);
 * a bare `@aleph/<name>` the manifest doesn't name is that package's
 * `src/index.ts`. Anything else is a library and is left out.
 */
export function resolveImport(from: string, spec: string, files: ReadonlySet<string>, exported: ReadonlyMap<string, string> = new Map()): string | null {
  if (spec.startsWith('.')) {
    const joined = path.posix.join(path.posix.dirname(from), spec)
    if (/\.tsx?$/.test(joined) && files.has(joined)) return joined
    const base = joined.replace(/\.(js|jsx|mjs)$/, '')
    for (const candidate of [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) if (files.has(candidate)) return candidate
    return null
  }
  const named = exported.get(spec)
  if (named !== undefined) return files.has(named) ? named : null
  const pkg = /^@aleph\/([^/]+)$/.exec(spec)?.[1]
  if (pkg === undefined) return null
  const entry = `packages/${pkg}/src/index.ts`
  return files.has(entry) ? entry : null
}

export interface Declared {
  symbols: Array<{ name: string; kind: Kind }>
  /** The specifiers of `export * from`. */
  stars: string[]
  /** `export { orig as name } from from`: a link to a symbol another file holds. */
  named: Array<{ name: string; from: string; orig: string }>
}

const hasExport = (node: ts.Node): boolean => ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword)

function bindingNames(name: ts.BindingName): string[] {
  if (ts.isIdentifier(name)) return [name.text]
  return name.elements.flatMap((el) => (ts.isBindingElement(el) ? bindingNames(el.name) : []))
}

function sourceOf(text: string, file: string): ts.SourceFile {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
}

/** What a file declares at its top level for others to import, and the re-exports it forwards. */
export function declaredSymbols(text: string, file: string): Declared {
  const sf = sourceOf(text, file)
  const out: Declared = { symbols: [], stars: [], named: [] }
  const locals = new Map<string, Kind>()
  const exported: Array<{ name: string; kind: Kind }> = []
  const declare = (name: string, kind: Kind, isExported: boolean): void => {
    locals.set(name, kind)
    if (isExported) exported.push({ name, kind })
  }
  for (const st of sf.statements) {
    const exp = hasExport(st)
    if (ts.isFunctionDeclaration(st) && st.name !== undefined) declare(st.name.text, 'function', exp)
    else if (ts.isClassDeclaration(st) && st.name !== undefined) declare(st.name.text, 'class', exp)
    else if (ts.isTypeAliasDeclaration(st)) declare(st.name.text, 'type', exp)
    else if (ts.isInterfaceDeclaration(st)) declare(st.name.text, 'interface', exp)
    else if (ts.isEnumDeclaration(st)) declare(st.name.text, 'enum', exp)
    else if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) for (const n of bindingNames(d.name)) declare(n, 'const', exp)
    } else if (ts.isExportDeclaration(st)) {
      const spec = st.moduleSpecifier !== undefined && ts.isStringLiteral(st.moduleSpecifier) ? st.moduleSpecifier.text : undefined
      if (st.exportClause === undefined) {
        if (spec !== undefined) out.stars.push(spec)
      } else if (ts.isNamedExports(st.exportClause)) {
        for (const el of st.exportClause.elements) {
          const orig = (el.propertyName ?? el.name).text
          if (spec !== undefined) out.named.push({ name: el.name.text, from: spec, orig })
          else exported.push({ name: el.name.text, kind: locals.get(orig) ?? (st.isTypeOnly ? 'type' : 'const') })
        }
      }
    }
  }
  // why: an export list may name a local declared after it, so kinds are read in a second pass
  out.symbols = exported.map((e) => ({ name: e.name, kind: locals.get(e.name) ?? e.kind }))
  return out
}

interface Parsed {
  declared: Declared
  /** Import declarations: the specifier and the names taken, `ns` for `import * as ns`. */
  imports: Array<{ spec: string; names: string[]; ns: string | null }>
  sf: ts.SourceFile
}

function parse(file: SourceFile): Parsed {
  const sf = sourceOf(file.text, file.path)
  const imports: Parsed['imports'] = []
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier)) continue
    const clause = st.importClause
    if (clause?.namedBindings === undefined) continue
    if (ts.isNamespaceImport(clause.namedBindings)) imports.push({ spec: st.moduleSpecifier.text, names: [], ns: clause.namedBindings.name.text })
    else imports.push({ spec: st.moduleSpecifier.text, names: clause.namedBindings.elements.map((el) => (el.propertyName ?? el.name).text), ns: null })
  }
  return { declared: declaredSymbols(file.text, file.path), imports, sf }
}

/** `ns.name` read through a namespace import, as a value or as a type: the set of names used. */
function namespaceUses(sf: ts.SourceFile, ns: string): Set<string> {
  const used = new Set<string>()
  const visit = (n: ts.Node): void => {
    if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === ns) used.add(n.name.text)
    else if (ts.isQualifiedName(n) && ts.isIdentifier(n.left) && n.left.text === ns) used.add(n.right.text)
    ts.forEachChild(n, visit)
  }
  visit(sf)
  return used
}

/**
 * The symbols of the area files, ranked. A symbol's count is the number of distinct
 * non-test files that import it, chasing `export *` and named re-exports, plus
 * those that use it as `ns.name` through `import * as ns`. A default import and a
 * dynamic `import()` do not count, and tests give no reference. A symbol nobody
 * imports is left out.
 */
export function rank(files: SourceFile[], exported: ReadonlyMap<string, string> = new Map()): Ranked[] {
  const live = files.filter((f) => /\.tsx?$/.test(f.path) && !f.path.endsWith('.d.ts') && !isTestPath(f.path))
  const paths = new Set(live.map((f) => f.path))
  const parsed = new Map(live.map((f) => [f.path, parse(f)]))

  const memo = new Map<string, { file: string; name: string } | null>()
  function lookup(file: string, name: string, seen: Set<string>): { file: string; name: string } | null {
    const key = `${file}\0${name}`
    const hit = memo.get(key)
    if (hit !== undefined) return hit
    if (seen.has(key)) return null
    seen.add(key)
    const p = parsed.get(file)
    let found: { file: string; name: string } | null = null
    if (p !== undefined) {
      if (p.declared.symbols.some((s) => s.name === name)) found = { file, name }
      const link = p.declared.named.find((l) => l.name === name)
      if (found === null && link !== undefined) {
        const target = resolveImport(file, link.from, paths, exported)
        if (target !== null) found = lookup(target, link.orig, seen)
      }
      if (found === null && name !== 'default') {
        for (const star of p.declared.stars) {
          const target = resolveImport(file, star, paths, exported)
          if (target === null) continue
          found = lookup(target, name, seen)
          if (found !== null) break
        }
      }
    }
    if (found !== null) memo.set(key, found)
    return found
  }

  const importers = new Map<string, Set<string>>()
  const count = (origin: { file: string; name: string } | null, from: string): void => {
    if (origin === null || origin.file === from) return
    const key = `${origin.file}\0${origin.name}`
    let set = importers.get(key)
    if (set === undefined) importers.set(key, (set = new Set()))
    set.add(from)
  }
  for (const [file, p] of parsed) {
    for (const imp of p.imports) {
      const target = resolveImport(file, imp.spec, paths, exported)
      if (target === null) continue
      const names = imp.ns === null ? imp.names : [...namespaceUses(p.sf, imp.ns)]
      for (const name of names) count(lookup(target, name, new Set()), file)
    }
  }

  const ranked: Ranked[] = []
  for (const [file, p] of parsed) {
    if (!AREAS.some((a) => inArea(file, a.prefix))) continue
    for (const s of p.declared.symbols) {
      const refs = importers.get(`${file}\0${s.name}`)?.size ?? 0
      if (refs > 0) ranked.push({ name: s.name, kind: s.kind, file, refs })
    }
  }
  return ranked.sort((a, b) => b.refs - a.refs || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
}

const HEADER = [
  '# Repo map',
  '',
  'The most-imported exported symbols of each area, so a session finds what exists before writing it again.',
  'Generated: `pnpm repo-map` writes this file from the source, and the commit hook refreshes it; do not edit it by hand.',
  'A number is the count of source files that import the symbol, chasing `export *` and named re-exports, plus the files that use it as `ns.name` through `import * as ns`.',
  'Not counted: tests, a default import, a dynamic `import()` and the `.astro` files, which are not read. A symbol nobody imports is left out.',
  'For signatures, run `pnpm find-similar <words>` (by name, by signature, or `--like <file>`).',
  "For what a folder is for and what it must not import, read the folder's `README.md`.",
  '',
]

function cut(line: string): string {
  return line.length <= LINE_LIMIT ? line : `${line.slice(0, LINE_LIMIT - 3)}...`
}

/** The map text. `top` caps every area at that many symbols (the areas' own caps when absent). */
export function renderMap(ranked: Ranked[], top?: number): string {
  const lines = [...HEADER]
  for (const area of AREAS) {
    const mine = ranked.filter((r) => inArea(r.file, area.prefix))
    const shown = mine.slice(0, top ?? area.top)
    lines.push(`## ${area.prefix}`, '', `Showing ${String(shown.length)} of ${String(mine.length)}, most imported first.`, '')
    for (const r of shown) lines.push(cut(`- \`${r.name}\` (${r.kind}) ${r.file}, ${String(r.refs)} ${r.refs === 1 ? 'file' : 'files'}`))
    lines.push('')
  }
  return `${lines.join('\n').trimEnd()}\n`
}
