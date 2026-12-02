// What `pnpm find-similar` is made of (docs/plans/code-health.md, CH2): an index
// of the functions a file declares at its top level, each with its name, its
// signature and two hashes of its body, and the searches over that index. The
// index is a function of source text, so a test holds it with small made-up
// files. The command that reads the repository is `find-similar.ts`.
//
// Two hashes, because a copy comes in two sizes:
//   body   the body with its locals renamed to numbers: the same function
//          under other names, which jscpd's token run misses when a name
//          falls inside it.
//   shape  the body with every name and literal blanked: the same structure
//          with other values, a near copy.
import { createHash } from 'node:crypto'
import ts from 'typescript'

export interface FunctionEntry {
  name: string
  file: string
  line: number
  exported: boolean
  /** The signature as `(string, number?) => boolean`: types only, no parameter names. */
  signature: string
  bodyHash: string
  shapeHash: string
  /** Tokens in the body: a body shorter than a few is too small to be called a copy. */
  size: number
}

export interface Match {
  entry: FunctionEntry
  score: number
  why: string
}

const LITERALS = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NumericLiteral,
  ts.SyntaxKind.BigIntLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
  ts.SyntaxKind.RegularExpressionLiteral,
])

function hash(tokens: string[]): string {
  return createHash('sha1').update(tokens.join(' ')).digest('hex').slice(0, 16)
}

function isLeaf(node: ts.Node, sf: ts.SourceFile): boolean {
  return node.getChildCount(sf) === 0
}

/** Every name a function declares for itself: parameters, variables, binding patterns, inner functions, type parameters. */
function declaredNames(root: ts.Node): string[] {
  const names: string[] = []
  const addBinding = (name: ts.BindingName): void => {
    if (ts.isIdentifier(name)) names.push(name.text)
    else for (const el of name.elements) if (ts.isBindingElement(el)) addBinding(el.name)
  }
  const visit = (n: ts.Node): void => {
    if (ts.isParameter(n) || ts.isVariableDeclaration(n)) addBinding(n.name)
    else if (ts.isFunctionDeclaration(n) && n.name !== undefined) names.push(n.name.text)
    else if (ts.isTypeParameterDeclaration(n)) names.push(n.name.text)
    ts.forEachChild(n, visit)
  }
  ts.forEachChild(root, visit)
  return names
}

/** A name written after a dot or as an object key is a property, and keeps its text under any renaming. */
function isPropertyName(node: ts.Node): boolean {
  const p = node.parent
  if (ts.isPropertyAccessExpression(p)) return p.name === node
  if (ts.isPropertyAssignment(p) || ts.isQualifiedName(p)) return (ts.isQualifiedName(p) ? p.right : p.name) === node
  return false
}

function bodyTokens(fn: ts.Node, body: ts.Node, sf: ts.SourceFile, ownName: string): { body: string[]; shape: string[] } {
  const locals = new Map<string, string>()
  for (const name of declaredNames(fn)) if (!locals.has(name)) locals.set(name, `$${String(locals.size)}`)
  if (ownName !== '') locals.set(ownName, '$self')
  const bodyOut: string[] = []
  const shapeOut: string[] = []
  const walk = (n: ts.Node): void => {
    if (!isLeaf(n, sf)) {
      for (const c of n.getChildren(sf)) walk(c)
      return
    }
    const text = n.getText(sf)
    if (n.kind === ts.SyntaxKind.Identifier) {
      bodyOut.push(isPropertyName(n) ? text : (locals.get(text) ?? text))
      shapeOut.push('id')
    } else if (LITERALS.has(n.kind)) {
      bodyOut.push(text)
      shapeOut.push('lit')
    } else if (n.kind !== ts.SyntaxKind.EndOfFileToken && text.trim() !== '') {
      bodyOut.push(text)
      shapeOut.push(text)
    }
  }
  walk(body)
  return { body: bodyOut, shape: shapeOut }
}

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim()

function signatureOf(fn: ts.SignatureDeclaration, sf: ts.SourceFile): string {
  const params = fn.parameters.map((p) => {
    const type = p.type === undefined ? 'unknown' : squash(p.type.getText(sf))
    return `${p.dotDotDotToken === undefined ? '' : '...'}${type}${p.questionToken === undefined || p.initializer !== undefined ? '' : '?'}`
  })
  return `(${params.join(', ')}) => ${fn.type === undefined ? '' : squash(fn.type.getText(sf))}`.replace(/ => $/, ' =>')
}

type FunctionLike = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression

function functionOf(stmt: ts.Statement): Array<{ name: string; fn: FunctionLike; at: ts.Node }> {
  if (ts.isFunctionDeclaration(stmt) && stmt.body !== undefined) {
    return [{ name: stmt.name?.text ?? 'default', fn: stmt, at: stmt }]
  }
  if (!ts.isVariableStatement(stmt)) return []
  const found: Array<{ name: string; fn: FunctionLike; at: ts.Node }> = []
  for (const d of stmt.declarationList.declarations) {
    const init = d.initializer
    if (ts.isIdentifier(d.name) && init !== undefined && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
      found.push({ name: d.name.text, fn: init, at: d })
    }
  }
  return found
}

function exportedNames(sf: ts.SourceFile): Set<string> {
  const names = new Set<string>()
  for (const s of sf.statements) {
    if (!ts.isExportDeclaration(s) || s.moduleSpecifier !== undefined) continue
    if (s.exportClause !== undefined && ts.isNamedExports(s.exportClause)) {
      for (const el of s.exportClause.elements) names.add((el.propertyName ?? el.name).text)
    }
  }
  return names
}

function hasExportModifier(stmt: ts.Statement): boolean {
  return ts.canHaveModifiers(stmt) && (ts.getModifiers(stmt) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
}

/** The functions a file declares at its top level, exported or not. */
export function indexSource(file: string, text: string): FunctionEntry[] {
  const kind = file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind)
  const named = exportedNames(sf)
  const out: FunctionEntry[] = []
  for (const stmt of sf.statements) {
    for (const { name, fn, at } of functionOf(stmt)) {
      const body = fn.body
      if (body === undefined) continue
      const tokens = bodyTokens(fn, body, sf, name)
      out.push({
        name,
        file,
        line: sf.getLineAndCharacterOfPosition(at.getStart(sf)).line + 1,
        exported: hasExportModifier(stmt) || named.has(name),
        signature: signatureOf(fn, sf),
        bodyHash: hash(tokens.body),
        shapeHash: hash(tokens.shape),
        size: tokens.body.length,
      })
    }
  }
  return out
}

/** Words of a camelCase, snake_case or kebab-case name, lower case. */
export function words(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w !== '')
}

/** Splits at the commas that sit outside brackets, so `Map<string, number>` stays one type. */
function splitTopLevel(text: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i)
    if ('<([{'.includes(c)) depth++
    else if (c === '>' && text.charAt(i - 1) === '=') continue
    else if ('>)]}'.includes(c)) depth--
    else if (c === ',' && depth === 0) {
      parts.push(text.slice(start, i))
      start = i + 1
    }
  }
  parts.push(text.slice(start))
  return parts.map((p) => p.trim()).filter((p) => p !== '')
}

/** A signature a person types, `(path: string, n?: number): boolean` or `(string, number?) => boolean`, in the index's form. */
export function normaliseSignature(query: string): string {
  const open = query.indexOf('(')
  let close = -1
  let depth = 0
  for (let i = open; i >= 0 && i < query.length; i++) {
    if (query.charAt(i) === '(') depth++
    if (query.charAt(i) === ')' && --depth === 0) {
      close = i
      break
    }
  }
  if (open < 0 || close < 0) return ''
  const params = splitTopLevel(query.slice(open + 1, close)).map((p) => {
    const rest = p.startsWith('...') ? '...' : ''
    const bare = p.replace(/^\.\.\./, '')
    const colon = bare.search(/:/)
    const optional = /^[\w$]+\?/.test(bare) || bare.endsWith('?')
    const type = colon >= 0 ? bare.slice(colon + 1).trim() : bare.replace(/\?$/, '').trim()
    return `${rest}${squash(type)}${optional ? '?' : ''}`
  })
  const after = query.slice(close + 1).replace(/^\s*(=>|:)\s*/, '')
  return `(${params.join(', ')}) => ${squash(after)}`.replace(/ => $/, ' =>')
}

const byScore = (a: Match, b: Match): number =>
  b.score - a.score || Number(b.entry.exported) - Number(a.entry.exported) || a.entry.file.localeCompare(b.entry.file)

/** Functions whose name shares words with the query, the closest first. */
export function searchByName(index: FunctionEntry[], query: string, limit = 15): Match[] {
  const wanted = words(query)
  if (wanted.length === 0) return []
  const lowered = query.toLowerCase()
  const matches: Match[] = []
  for (const entry of index) {
    const have = new Set(words(entry.name))
    const shared = wanted.filter((w) => have.has(w)).length
    const contains = entry.name.toLowerCase().includes(lowered)
    if (shared === 0 && !contains) continue
    const score = shared / wanted.length + (contains ? 1 : 0) - Math.max(0, have.size - wanted.length) * 0.01
    matches.push({ entry, score, why: contains ? 'name contains the query' : `${String(shared)} of ${String(wanted.length)} words in the name` })
  }
  return matches.sort(byScore).slice(0, limit)
}

/** Functions whose signature equals the query's, and those that differ only in the return type. */
export function searchBySignature(index: FunctionEntry[], query: string, limit = 15): Match[] {
  const want = normaliseSignature(query)
  if (want === '') return []
  const wantParams = want.slice(0, want.lastIndexOf(') =>') + 1)
  const noReturn = want.endsWith('=>')
  const matches: Match[] = []
  for (const entry of index) {
    if (entry.signature === want) matches.push({ entry, score: 2, why: 'same signature' })
    else if (entry.signature.startsWith(`${wantParams} =>`)) {
      matches.push(noReturn ? { entry, score: 2, why: 'same parameters' } : { entry, score: 1, why: 'same parameters, another return type' })
    }
  }
  return matches.sort(byScore).slice(0, limit)
}

/** The other functions with a body equal to this one's (renamed) or built the same way (a near copy). */
export function searchByBody(index: FunctionEntry[], target: FunctionEntry, minSize: number, limit = 15): Match[] {
  if (target.size < minSize) return []
  const matches: Match[] = []
  for (const entry of index) {
    if (entry.file === target.file && entry.line === target.line) continue
    if (entry.size < minSize) continue
    if (entry.bodyHash === target.bodyHash) matches.push({ entry, score: 2, why: 'same body, names may differ' })
    else if (entry.shapeHash === target.shapeHash) matches.push({ entry, score: 1, why: 'same structure, other names or values' })
  }
  return matches.sort(byScore).slice(0, limit)
}

/** Groups of functions in more than one place with one body, the largest bodies first. */
export function duplicateGroups(index: FunctionEntry[], minSize: number): FunctionEntry[][] {
  const groups = new Map<string, FunctionEntry[]>()
  for (const entry of index) {
    if (entry.size < minSize) continue
    groups.set(entry.bodyHash, [...(groups.get(entry.bodyHash) ?? []), entry])
  }
  return [...groups.values()].filter((g) => g.length > 1).sort((a, b) => (b[0]?.size ?? 0) * b.length - (a[0]?.size ?? 0) * a.length)
}
