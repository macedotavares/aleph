// What `pnpm test:inventory` is made of (docs/plans/test-audit.md, step 2): the
// rules that turn the text of the tracked files into the inventory of the tests.
// Every function here takes text and returns data, so a test holds each rule with
// small made-up files. The command that reads the repository is `test-inventory.ts`.
//
// What a field means is stated where it is built. Two limits apply to all of them:
// imports are direct (a test that imports a barrel names the barrel), and a
// channel is "named" by a string literal equal to its name.
import ts from 'typescript'

export type Area = 'org' | 'shared' | 'main' | 'renderer' | 'e2e' | 'quality' | 'other'
export type MockKind = 'electron' | 'own' | 'package'
export type ChannelKind = 'read' | 'upkeep' | 'write'

export interface Mock {
  module: string
  kind: MockKind
  /** The tracked file an own-module mock replaces, when the path resolves. */
  file: string | null
}

export interface TestFacts {
  lines: number
  /** Every describe and test title, joined with ` > `, in source order. */
  titles: string[]
  /** The specifiers the file imports, exports from or loads dynamically (tests' own `vi.mock` paths excluded). */
  imports: string[]
  mocks: Mock[]
  /** The file holds a walk: the shared walk's `walkOps(`, a `SCENARIOS` table or `seeded(`. */
  walk: boolean
  /** Calls of `setTimeout(` and `.waitForTimeout(`: time the test waits for no event. */
  fixedWaits: number
  /** Calls of `test.setTimeout(` and `test.slow(`: a raised time limit. */
  raisedLimits: number
  /** The file uses vitest's fake clock. */
  fakeClock: boolean
  /** The string literals of the file, deduplicated, kept for matching channel names and selectors. */
  literals: string[]
}

export interface ChannelFacts {
  name: string
  kind: ChannelKind
  /** `namespace.function` of the first service call the registry's entry makes, or null. */
  service: string | null
  /** The tracked file that namespace imports, or null. */
  serviceFile: string | null
}

export function isTestFile(file: string): boolean {
  return /\.(test|spec)\.tsx?$/.test(file)
}

export function areaOf(file: string): Area {
  if (file.startsWith('scripts/quality/')) return 'quality'
  const [, pkg = '', first = ''] = file.split('/')
  if (pkg === 'org' && first === 'src') return 'org'
  if (pkg === 'shared' && first === 'src') return 'shared'
  if (pkg === 'desktop') {
    if (first === 'e2e') return 'e2e'
    if (first === 'src') return 'renderer'
    if (first === 'electron' || first === 'test-support') return 'main'
  }
  return 'other'
}

// ---------------------------------------------------------------------------
// Reading one test file

const SUITE_ROOTS = new Set(['describe', 'suite'])
const CASE_ROOTS = new Set(['it', 'test'])
const CASE_MODIFIERS = new Set(['skip', 'only', 'concurrent', 'todo', 'fails', 'each', 'fixme', 'fail', 'sequential'])

function sourceFileOf(file: string, text: string): ts.SourceFile {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, /\.tsx$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
}

/** `it`, `it.skip`, `test.describe.serial`, `it.each(rows)`: the root name and the modifiers after it. */
function calleeParts(expr: ts.Expression): { root: string; modifiers: string[] } | null {
  const modifiers: string[] = []
  let cur: ts.Expression = expr
  for (;;) {
    if (ts.isIdentifier(cur)) return { root: cur.text, modifiers: modifiers.reverse() }
    if (ts.isPropertyAccessExpression(cur)) {
      modifiers.push(cur.name.text)
      cur = cur.expression
    } else if (ts.isCallExpression(cur)) cur = cur.expression
    else return null
  }
}

function literalText(node: ts.Expression, sf: ts.SourceFile): string | null {
  if (ts.isStringLiteralLike(node)) return node.text
  if (ts.isTemplateExpression(node)) return node.getText(sf).slice(1, -1)
  return null
}

function kindOfMock(spec: string): MockKind {
  if (spec === 'electron' || spec.startsWith('electron/') || spec.startsWith('node:electron')) return 'electron'
  if (spec.startsWith('.') || spec.startsWith('/') || spec.startsWith('@aleph/')) return 'own'
  return 'package'
}

export function analyseTest(file: string, text: string): TestFacts {
  const sf = sourceFileOf(file, text)
  const titles: string[] = []
  const imports: string[] = []
  const mocks: Mock[] = []
  const literals = new Set<string>()
  let fixedWaits = 0
  let raisedLimits = 0
  let fakeClock = false

  const visit = (node: ts.Node, suites: string[]): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier !== undefined && ts.isStringLiteralLike(node.moduleSpecifier)) {
      imports.push(node.moduleSpecifier.text)
    }
    if (ts.isStringLiteralLike(node)) literals.add(node.text)
    let inner = suites
    if (ts.isCallExpression(node)) {
      const callee = node.expression
      const arg = node.arguments[0]
      if (callee.kind === ts.SyntaxKind.ImportKeyword && arg !== undefined && ts.isStringLiteralLike(arg)) imports.push(arg.text)
      if (ts.isIdentifier(callee) && callee.text === 'require' && arg !== undefined && ts.isStringLiteralLike(arg)) imports.push(arg.text)
      if (ts.isIdentifier(callee) && callee.text === 'setTimeout') fixedWaits++
      if (ts.isPropertyAccessExpression(callee)) {
        const name = callee.name.text
        const owner = ts.isIdentifier(callee.expression) ? callee.expression.text : ''
        if (name === 'waitForTimeout') fixedWaits++
        if (owner === 'test' && (name === 'setTimeout' || name === 'slow')) raisedLimits++
        if (owner === 'vi' && name === 'useFakeTimers') fakeClock = true
        if (owner === 'vi' && (name === 'mock' || name === 'doMock') && arg !== undefined && ts.isStringLiteralLike(arg)) {
          mocks.push({ module: arg.text, kind: kindOfMock(arg.text), file: null })
        }
      }
      const parts = calleeParts(callee)
      const title = arg === undefined ? null : literalText(arg, sf)
      if (parts !== null && title !== null) {
        const isSuite = SUITE_ROOTS.has(parts.root) || (parts.root === 'test' && parts.modifiers.includes('describe'))
        const isCase = !isSuite && CASE_ROOTS.has(parts.root) && parts.modifiers.every((m) => CASE_MODIFIERS.has(m))
        if (isSuite || isCase) {
          const full = [...suites, title].join(' > ')
          if (isCase) titles.push(full)
          else inner = [...suites, title]
        }
      }
    }
    ts.forEachChild(node, (c) => {
      visit(c, inner)
    })
  }
  visit(sf, [])

  return {
    lines: text === '' ? 0 : text.replace(/\n$/, '').split('\n').length,
    titles,
    imports,
    mocks,
    walk: /walkOps\(|SCENARIOS|seeded\(/.test(text),
    fixedWaits,
    raisedLimits,
    fakeClock,
    literals: [...literals].sort(),
  }
}

/** Every import of a source file, for the importer count: no titles, no literals. */
export function importsOf(file: string, text: string): string[] {
  const sf = sourceFileOf(file, text)
  const out: string[] = []
  const visit = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier !== undefined && ts.isStringLiteralLike(node.moduleSpecifier)) {
      out.push(node.moduleSpecifier.text)
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const arg = node.arguments[0]
      if (arg !== undefined && ts.isStringLiteralLike(arg)) out.push(arg.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return out
}

/** The tracked file a specifier names, or null for a package outside the repo. Handles `./x`, `./x.js` (a `.ts` source), `./dir` (its index) and `@aleph/<pkg>`. */
export function resolveImport(from: string, spec: string, known: ReadonlySet<string>): string | null {
  let base: string
  const aleph = /^@aleph\/([^/]+)(?:\/(.+))?$/.exec(spec)
  if (aleph !== null) base = aleph[2] === undefined ? `packages/${aleph[1] ?? ''}/src/index` : `packages/${aleph[1] ?? ''}/src/${aleph[2]}`
  else if (spec.startsWith('.')) base = joinPath(from.split('/').slice(0, -1), spec)
  else return null
  const stem = base.replace(/\.(js|jsx|mjs)$/, '')
  for (const candidate of [base, `${stem}.ts`, `${stem}.tsx`, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
    if (known.has(candidate)) return candidate
  }
  return null
}

function joinPath(dir: string[], rel: string): string {
  const parts = [...dir]
  for (const seg of rel.split('/')) {
    if (seg === '.' || seg === '') continue
    if (seg === '..') parts.pop()
    else parts.push(seg)
  }
  return parts.join('/')
}

// ---------------------------------------------------------------------------
// Channels

/**
 * The channels of `activity-channels.ts`'s `CHANNELS` table, each with its kind
 * (an entry that is the bare `READ` or `UPKEEP` constant, else a write) and the
 * first `namespace.function` service call its entry in `registry.ts` makes.
 */
export function parseChannels(
  activityText: string,
  registryText: string,
): Array<{ name: string; kind: ChannelKind; service: string | null; namespace: string | null }> {
  const activity = sourceFileOf('activity-channels.ts', activityText)
  const registry = sourceFileOf('registry.ts', registryText)
  const kinds = new Map<string, ChannelKind>()
  const visitActivity = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'CHANNELS' &&
      node.initializer !== undefined &&
      ts.isObjectLiteralExpression(node.initializer)
    ) {
      for (const prop of node.initializer.properties) {
        const name = propertyKey(prop)
        if (name === null || !ts.isPropertyAssignment(prop)) continue
        const init = prop.initializer
        const bare = ts.isIdentifier(init) ? init.text : ''
        kinds.set(name, bare === 'READ' ? 'read' : bare === 'UPKEEP' ? 'upkeep' : 'write')
      }
      return
    }
    ts.forEachChild(node, visitActivity)
  }
  visitActivity(activity)

  const services = new Map<string, string>()
  const visitRegistry = (node: ts.Node): void => {
    if (ts.isPropertyAssignment(node)) {
      const name = propertyKey(node)
      if (name !== null && kinds.has(name) && !services.has(name)) {
        const call = firstNamespaceCall(node.initializer)
        if (call !== null) services.set(name, call)
      }
    }
    ts.forEachChild(node, visitRegistry)
  }
  visitRegistry(registry)

  return [...kinds.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, kind]) => {
      const service = services.get(name) ?? null
      return { name, kind, service, namespace: service === null ? null : (service.split('.')[0] ?? null) }
    })
}

function propertyKey(prop: ts.ObjectLiteralElementLike): string | null {
  if (!ts.isPropertyAssignment(prop) && !ts.isShorthandPropertyAssignment(prop)) return null
  const n = prop.name
  return ts.isIdentifier(n) || ts.isStringLiteralLike(n) ? n.text : null
}

function firstNamespaceCall(node: ts.Node): string | null {
  let found: string | null = null
  const visit = (n: ts.Node): void => {
    if (found !== null) return
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ts.isIdentifier(n.expression.expression)) {
      found = `${n.expression.expression.text}.${n.expression.name.text}`
      return
    }
    ts.forEachChild(n, visit)
  }
  visit(node)
  return found
}

/** The strings a file passes as the first argument of a call: the channels `src/lib/ipc.ts` invokes. A name in a list or a set is no call. */
export function calledNames(text: string): Set<string> {
  const sf = sourceFileOf('ipc.ts', text)
  const out = new Set<string>()
  const visit = (node: ts.Node): void => {
    const arg = ts.isCallExpression(node) ? node.arguments[0] : undefined
    if (arg !== undefined && ts.isStringLiteralLike(arg)) out.add(arg.text)
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return out
}

/** The namespace imports of a file (`import * as blocks from '../services/blocks.js'`): name to specifier. */
export function namespaceImports(text: string): Map<string, string> {
  const sf = sourceFileOf('registry.ts', text)
  const out = new Map<string, string>()
  for (const s of sf.statements) {
    const bindings = ts.isImportDeclaration(s) ? s.importClause?.namedBindings : undefined
    if (ts.isImportDeclaration(s) && bindings !== undefined && ts.isNamespaceImport(bindings) && ts.isStringLiteralLike(s.moduleSpecifier)) {
      out.set(bindings.name.text, s.moduleSpecifier.text)
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Class selectors

const HTML_TAGS = new Set([
  'a',
  'button',
  'div',
  'span',
  'li',
  'ul',
  'ol',
  'p',
  'svg',
  'img',
  'input',
  'textarea',
  'label',
  'section',
  'header',
  'main',
  'nav',
  'td',
  'tr',
  'table',
  'canvas',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
])

/** File extensions a spec names alone, `f.endsWith('.webp')`: a dot and a word, and no class (EB4, docs/test-audit.md). */
const FILE_EXTENSIONS = new Set(['css', 'gif', 'html', 'jpeg', 'jpg', 'js', 'json', 'md', 'mov', 'mp4', 'org', 'pdf', 'png', 'svg', 'ts', 'tsx', 'txt', 'webp'])

/**
 * The CSS class names a spec's string literals look for. A literal counts only
 * when the whole of it reads as a selector, so a file name, a file's extension
 * alone or a sentence with a dot in it adds nothing. `[class*="x"]` and its
 * relatives count as well.
 */
export function selectorClasses(literals: readonly string[]): string[] {
  const out = new Set<string>()
  for (const lit of literals) {
    for (const m of lit.matchAll(/\[class[*^~$|]?=["']?([A-Za-z_][\w-]*)/g)) out.add(m[1] ?? '')
    if (!/^[\w\s.#[\]="'*^$~>+:,()-]+$/.test(lit)) continue
    if (lit.startsWith('.') && FILE_EXTENSIONS.has(lit.slice(1).toLowerCase())) continue
    for (const m of lit.matchAll(/(?:^|[\s>+~,(\])])(?:([a-z][a-z0-9]*))?\.([A-Za-z_][\w-]*)/g))
      if (m[1] === undefined || HTML_TAGS.has(m[1])) out.add(m[2] ?? '')
  }
  out.delete('')
  return [...out].sort()
}

/** Every identifier-like token of the renderer's files (hyphens kept), for deciding whether a class name still exists there. */
export function rendererTokens(texts: Iterable<string>): { tokens: Set<string>; prefixes: string[] } {
  const tokens = new Set<string>()
  for (const text of texts) for (const m of text.matchAll(/[A-Za-z_][\w-]*/g)) tokens.add(m[0])
  // A class built as `chip-${kind}` leaves the token `chip-`: it holds every class that starts with it.
  const prefixes = [...tokens].filter((t) => /[-_]$/.test(t) && t.length >= 4).sort()
  return { tokens, prefixes }
}

export function rendererHolds(cls: string, held: { tokens: Set<string>; prefixes: string[] }): boolean {
  return held.tokens.has(cls) || held.prefixes.some((p) => cls.startsWith(p))
}

// ---------------------------------------------------------------------------
// Git dates

/**
 * `git log --no-renames --name-only --format=@@%h%x09%cs`, newest commit first:
 * the first and the last commit (hash and date) that touched each file. A file
 * a rename carried is dated from its current path.
 */
export function commitDates(log: string): Map<string, { first: string; last: string }> {
  const out = new Map<string, { first: string; last: string }>()
  let current = ''
  for (const line of log.split('\n')) {
    if (line === '') continue
    if (line.startsWith('@@')) {
      const [hash = '', date = ''] = line.slice(2).split('\t')
      current = `${hash} ${date}`
      continue
    }
    const seen = out.get(line)
    if (seen === undefined) out.set(line, { first: current, last: current })
    else seen.first = current
  }
  return out
}

// ---------------------------------------------------------------------------
// The inventory

export interface InventoryInput {
  /** Tracked TypeScript files under packages/ and scripts/quality, with their text. */
  files: ReadonlyMap<string, string>
  /** The renderer's files (any extension) with their text, for the class-name check. */
  rendererFiles: ReadonlyMap<string, string>
  gitLog: string
  /** `eslint-suppressions.json`: file to rule to `{ count }`. */
  suppressions: Record<string, Record<string, { count: number }>>
  activityChannelsText: string
  registryText: string
  /** `src/lib/ipc.ts`'s text. */
  ipcText: string
}

export interface TestEntry {
  area: Area
  lines: number
  tests: number
  titles: string[]
  imports: string[]
  mocks: Mock[]
  walk: boolean
  fixedWaits: number
  raisedLimits: number
  fakeClock: boolean
  firstCommit: string | null
  lastCommit: string | null
  frozenLint: Record<string, number>
  frozenLintTotal: number
}

export interface SourceEntry {
  tests: string[]
  otherImporters: number
  onlyTests: boolean
}

export interface ChannelEntry extends ChannelFacts {
  tests: string[]
  specs: string[]
  calledByIpc: boolean
}

export interface Inventory {
  counts: Record<Area, number>
  testFiles: Record<string, TestEntry>
  sourceFiles: Record<string, SourceEntry>
  channels: ChannelEntry[]
  classSelectors: { looked: number; missing: Array<{ class: string; specs: string[] }> }
}

const AREAS: Area[] = ['org', 'shared', 'main', 'renderer', 'e2e', 'quality', 'other']

export function buildInventory(input: InventoryInput): Inventory {
  const known = new Set(input.files.keys())
  const dates = commitDates(input.gitLog)
  const testPaths = [...input.files.keys()].filter(isTestFile).sort()
  const facts = new Map<string, TestFacts>()
  const testFiles: Record<string, TestEntry> = {}
  const counts = Object.fromEntries(AREAS.map((a) => [a, 0])) as Record<Area, number>

  for (const file of testPaths) {
    const f = analyseTest(file, input.files.get(file) ?? '')
    facts.set(file, f)
    const area = areaOf(file)
    counts[area]++
    const lint = Object.fromEntries(Object.entries(input.suppressions[file] ?? {}).map(([rule, v]) => [rule, v.count]))
    const d = dates.get(file)
    testFiles[file] = {
      area,
      lines: f.lines,
      tests: f.titles.length,
      titles: f.titles,
      imports: [...new Set(f.imports.map((i) => resolveImport(file, i, known)).filter((r): r is string => r !== null))].sort(),
      mocks: f.mocks.map((m) => ({ ...m, file: resolveImport(file, m.module, known) })),
      walk: f.walk,
      fixedWaits: f.fixedWaits,
      raisedLimits: f.raisedLimits,
      fakeClock: f.fakeClock,
      firstCommit: d?.first ?? null,
      lastCommit: d?.last ?? null,
      frozenLint: lint,
      frozenLintTotal: Object.values(lint).reduce((a, b) => a + b, 0),
    }
  }

  const testImporters = new Map<string, Set<string>>()
  const otherImporters = new Map<string, Set<string>>()
  for (const [file, text] of input.files) {
    const bucket = isTestFile(file) ? testImporters : otherImporters
    const specs = isTestFile(file) ? (facts.get(file)?.imports ?? []) : importsOf(file, text)
    for (const spec of specs) {
      const target = resolveImport(file, spec, known)
      if (target === null || target === file) continue
      let set = bucket.get(target)
      if (set === undefined) bucket.set(target, (set = new Set()))
      set.add(file)
    }
  }
  const sourceFiles: Record<string, SourceEntry> = {}
  for (const file of [...testImporters.keys()].sort()) {
    if (isTestFile(file) || isTestSupport(file)) continue
    const others = [...(otherImporters.get(file) ?? [])].filter((o) => !isTestSupport(o))
    sourceFiles[file] = { tests: [...(testImporters.get(file) ?? [])].sort(), otherImporters: others.length, onlyTests: others.length === 0 }
  }

  const registryNs = namespaceImports(input.registryText)
  const registryFile = 'packages/desktop/electron/main/ipc/registry.ts'
  const ipcCalls = calledNames(input.ipcText)
  const channels: ChannelEntry[] = parseChannels(input.activityChannelsText, input.registryText).map((c) => {
    const spec = c.namespace === null ? undefined : registryNs.get(c.namespace)
    const named = (file: string): boolean => facts.get(file)?.literals.includes(c.name) === true
    return {
      name: c.name,
      kind: c.kind,
      service: c.service,
      serviceFile: spec === undefined ? null : resolveImport(registryFile, spec, known),
      tests: testPaths.filter((f) => areaOf(f) !== 'e2e' && named(f)),
      specs: testPaths.filter((f) => areaOf(f) === 'e2e' && named(f)),
      calledByIpc: ipcCalls.has(c.name),
    }
  })

  const held = rendererTokens(input.rendererFiles.values())
  const lookedFor = new Map<string, string[]>()
  for (const file of testPaths.filter((f) => areaOf(f) === 'e2e')) {
    for (const cls of selectorClasses(facts.get(file)?.literals ?? [])) lookedFor.set(cls, [...(lookedFor.get(cls) ?? []), file])
  }
  const missing = [...lookedFor.entries()]
    .filter(([cls]) => !rendererHolds(cls, held))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cls, specs]) => ({ class: cls, specs }))

  return { counts, testFiles, sourceFiles, channels, classSelectors: { looked: lookedFor.size, missing } }
}

/** Helpers that exist for tests (`test-support/`, the harness files): importing them does not make a source file live. */
function isTestSupport(file: string): boolean {
  return /\/(test-support|e2e|audit)\//.test(file) || isTestFile(file)
}
