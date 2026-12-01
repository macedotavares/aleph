// One pass over each file's syntax tree (measures 1, 3, 9, 10 and 11): line
// counts, comments, the counters, the security call sites and the tests'
// skips. It reads text and nothing else, so it needs no type information and
// two runs on one tree give the same facts.
import ts from 'typescript'
import type { RepoFile } from './files'
import { readSource } from './files'

/** A finding: the line it sits on, and a short text where the text helps. */
export interface Hit {
  line: number
  text?: string
}

export interface FileFacts {
  file: RepoFile
  lines: number
  codeLines: number
  commentLines: number
  blankLines: number
  counters: {
    asAny: Hit[]
    asUnknownAs: Hit[]
    angleAny: Hit[]
    explicitAny: number
    nonNull: number
    tsIgnore: Hit[]
    tsExpectError: Hit[]
    tsNocheck: Hit[]
    eslintDisable: Hit[]
    todo: Hit[]
    fixme: Hit[]
    emptyCatch: Hit[]
    testCases: number
    skip: Hit[]
    only: Hit[]
  }
  /** A suppression with no reason written beside it: its kind in `text`. */
  noReason: Hit[]
  security: {
    webPreferences: Hit[]
    shellOpen: Hit[]
    sqlInterpolated: Hit[]
    evalLike: Hit[]
    htmlSinks: Hit[]
    childProcess: Hit[]
    ipcMain: Array<Hit & { channel: string; params: number; validated: boolean }>
    ipcRenderer: Hit[]
    registryHandlers: Array<Hit & { channel: string; validated: boolean }>
  }
}

const VALIDATING = /^(parse|safeParse|validate\w*|assert\w*|check\w*)$/
const SQL_METHODS = new Set(['prepare', 'exec'])
const OPEN_METHODS = new Set(['openExternal', 'openPath', 'showItemInFolder'])
const CHILD_FUNCTIONS = new Set(['exec', 'execSync', 'spawn', 'spawnSync', 'execFile', 'execFileSync', 'fork'])
const HTML_PROPS = new Set(['innerHTML', 'outerHTML'])
const HTML_CALLS = new Set(['insertAdjacentHTML', 'createContextualFragment'])
const WEB_PREFERENCE_KEYS = new Set([
  'nodeIntegration',
  'contextIsolation',
  'sandbox',
  'webSecurity',
  'webviewTag',
  'allowRunningInsecureContent',
  'nodeIntegrationInWorker',
  'experimentalFeatures',
])

function prefsText(obj: ts.ObjectLiteralExpression, sf: ts.SourceFile): string {
  const parts: string[] = []
  for (const p of obj.properties) {
    if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && WEB_PREFERENCE_KEYS.has(p.name.text)) parts.push(`${p.name.text}: ${p.initializer.getText(sf)}`)
  }
  return parts.join(', ')
}

function lineOf(sf: ts.SourceFile, pos: number): number {
  return sf.getLineAndCharacterOfPosition(pos).line + 1
}

/** The name at the end of a call's callee, and what it is called on. */
function callee(node: ts.CallExpression): { name: string; on: string } {
  const e = node.expression
  if (ts.isIdentifier(e)) return { name: e.text, on: '' }
  if (ts.isPropertyAccessExpression(e)) return { name: e.name.text, on: e.expression.getText() }
  return { name: '', on: '' }
}

/** True when a node contains a call named like a validation (parse, validateX, assertX, checkX). */
function validates(node: ts.Node): boolean {
  let found = false
  const walk = (n: ts.Node): void => {
    if (found) return
    if (ts.isCallExpression(n)) {
      const { name } = callee(n)
      if (VALIDATING.test(name)) {
        found = true
        return
      }
    }
    ts.forEachChild(n, walk)
  }
  walk(node)
  return found
}

function hasInterpolation(n: ts.Expression | undefined): boolean {
  if (n === undefined) return false
  if (ts.isTemplateExpression(n)) return true
  if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const isStr = (x: ts.Expression): boolean => ts.isStringLiteralLike(x)
    return !(isStr(n.left) && isStr(n.right)) && (isStr(n.left) || isStr(n.right) || hasInterpolation(n.left) || hasInterpolation(n.right))
  }
  return false
}

/** The root identifier and the property names of `a.b.c`, as ['a', 'b', 'c']. */
function chain(e: ts.Expression): string[] {
  if (ts.isIdentifier(e)) return [e.text]
  if (ts.isPropertyAccessExpression(e)) return [...chain(e.expression), e.name.text]
  return []
}

const COMMENT_DIRECTIVE = /@ts-(ignore|expect-error|nocheck)\b(.*)/s
const ESLINT_DISABLE = /\beslint-disable(-next-line|-line)?\b(.*)/s

export function scanFile(root: string, file: RepoFile): FileFacts {
  const text = readSource(root, file.path)
  const sf = ts.createSourceFile(file.path, text, ts.ScriptTarget.Latest, true, file.path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const facts: FileFacts = {
    file,
    lines: 0,
    codeLines: 0,
    commentLines: 0,
    blankLines: 0,
    counters: {
      asAny: [],
      asUnknownAs: [],
      angleAny: [],
      explicitAny: 0,
      nonNull: 0,
      tsIgnore: [],
      tsExpectError: [],
      tsNocheck: [],
      eslintDisable: [],
      todo: [],
      fixme: [],
      emptyCatch: [],
      testCases: 0,
      skip: [],
      only: [],
    },
    noReason: [],
    security: {
      webPreferences: [],
      shellOpen: [],
      sqlInterpolated: [],
      evalLike: [],
      htmlSinks: [],
      childProcess: [],
      ipcMain: [],
      ipcRenderer: [],
      registryHandlers: [],
    },
  }
  const c = facts.counters
  const sec = facts.security

  // Comments: found as the leading and trailing trivia of the tree's nodes.
  const comments = new Map<number, ts.CommentRange>()
  const takeComments = (ranges: ts.CommentRange[] | undefined): void => {
    if (ranges === undefined) return
    for (const r of ranges) comments.set(r.pos, r)
  }
  const childProcessNames = new Set<string>()
  let importsChildProcess = false

  const visit = (node: ts.Node): void => {
    if (node.kind !== ts.SyntaxKind.JsxText) {
      takeComments(ts.getLeadingCommentRanges(text, node.pos))
      takeComments(ts.getTrailingCommentRanges(text, node.end))
    }
    switch (node.kind) {
      case ts.SyntaxKind.AnyKeyword:
        c.explicitAny++
        break
      case ts.SyntaxKind.NonNullExpression:
        c.nonNull++
        break
      case ts.SyntaxKind.AsExpression: {
        const n = node as ts.AsExpression
        const line = lineOf(sf, n.getStart(sf))
        if (n.type.kind === ts.SyntaxKind.AnyKeyword) c.asAny.push({ line })
        const inner = n.expression
        if (ts.isAsExpression(inner) && inner.type.kind === ts.SyntaxKind.UnknownKeyword) c.asUnknownAs.push({ line })
        break
      }
      case ts.SyntaxKind.TypeAssertionExpression: {
        const n = node as ts.TypeAssertion
        if (n.type.kind === ts.SyntaxKind.AnyKeyword) c.angleAny.push({ line: lineOf(sf, n.getStart(sf)) })
        break
      }
      case ts.SyntaxKind.CatchClause: {
        const n = node as ts.CatchClause
        if (n.block.statements.length === 0) {
          const inside = text.slice(n.block.getStart(sf) + 1, n.block.end - 1).trim()
          c.emptyCatch.push({ line: lineOf(sf, n.getStart(sf)), text: inside === '' ? 'bare' : 'comment' })
        }
        break
      }
      case ts.SyntaxKind.ImportDeclaration: {
        const n = node as ts.ImportDeclaration
        const spec = ts.isStringLiteral(n.moduleSpecifier) ? n.moduleSpecifier.text : ''
        if (spec === 'child_process' || spec === 'node:child_process') {
          importsChildProcess = true
          sec.childProcess.push({ line: lineOf(sf, n.getStart(sf)), text: 'import' })
          const nb = n.importClause?.namedBindings
          if (nb !== undefined && ts.isNamedImports(nb)) for (const el of nb.elements) childProcessNames.add((el.propertyName ?? el.name).text)
        }
        break
      }
      case ts.SyntaxKind.PropertyAssignment: {
        const n = node as ts.PropertyAssignment
        if (ts.isIdentifier(n.name) && n.name.text === 'webPreferences') {
          const line = lineOf(sf, n.getStart(sf))
          if (ts.isObjectLiteralExpression(n.initializer)) sec.webPreferences.push({ line, text: prefsText(n.initializer, sf) })
          else sec.webPreferences.push({ line, text: `-> ${n.initializer.getText(sf)}` })
        }
        break
      }
      case ts.SyntaxKind.BinaryExpression: {
        const n = node as ts.BinaryExpression
        if (n.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(n.left) && HTML_PROPS.has(n.left.name.text)) {
          sec.htmlSinks.push({ line: lineOf(sf, n.getStart(sf)), text: n.left.name.text })
        }
        break
      }
      case ts.SyntaxKind.JsxAttribute: {
        const n = node as ts.JsxAttribute
        if (ts.isIdentifier(n.name) && n.name.text === 'dangerouslySetInnerHTML') sec.htmlSinks.push({ line: lineOf(sf, n.getStart(sf)), text: 'dangerouslySetInnerHTML' })
        break
      }
      case ts.SyntaxKind.NewExpression: {
        const n = node as ts.NewExpression
        if (ts.isIdentifier(n.expression) && n.expression.text === 'Function') sec.evalLike.push({ line: lineOf(sf, n.getStart(sf)), text: 'new Function' })
        break
      }
      case ts.SyntaxKind.CallExpression: {
        const n = node as ts.CallExpression
        const { name, on } = callee(n)
        const line = lineOf(sf, n.getStart(sf))
        if (name === 'eval' && on === '') sec.evalLike.push({ line, text: 'eval' })
        if (OPEN_METHODS.has(name) && on === 'shell') sec.shellOpen.push({ line, text: `shell.${name}` })
        if (HTML_CALLS.has(name)) sec.htmlSinks.push({ line, text: name })
        if (name === 'write' && on === 'document') sec.htmlSinks.push({ line, text: 'document.write' })
        if (on !== '' && SQL_METHODS.has(name) && hasInterpolation(n.arguments[0])) sec.sqlInterpolated.push({ line, text: `${on}.${name}` })
        if (on === '' && (name === 'statement' || name === 'stmt') && hasInterpolation(n.arguments[1])) sec.sqlInterpolated.push({ line, text: name })
        if (importsChildProcess && CHILD_FUNCTIONS.has(name) && (on === '' ? childProcessNames.has(name) : /child_process|cp$|childProcess/.test(on))) {
          sec.childProcess.push({ line, text: name })
        }
        if (on === 'ipcMain' && (name === 'handle' || name === 'on' || name === 'once')) {
          const listener = n.arguments[1]
          const channel = n.arguments[0] !== undefined && ts.isStringLiteralLike(n.arguments[0]) ? n.arguments[0].text : '(dynamic)'
          const fn = listener !== undefined && (ts.isArrowFunction(listener) || ts.isFunctionExpression(listener)) ? listener : undefined
          sec.ipcMain.push({
            line,
            channel,
            params: fn === undefined ? 0 : Math.max(0, fn.parameters.length - 1),
            validated: fn !== undefined && validates(fn.body),
          })
        }
        if (on === 'ipcRenderer' && ['invoke', 'send', 'sendSync', 'on', 'once'].includes(name)) {
          const ch = n.arguments[0] !== undefined && ts.isStringLiteralLike(n.arguments[0]) ? n.arguments[0].text : '(dynamic)'
          sec.ipcRenderer.push({ line, text: `${name}:${ch}` })
        }
        // Tests: it(), test(), and their skip and only forms.
        const ch = chain(n.expression)
        const root0 = ch[0]
        if (root0 !== undefined && ['it', 'test', 'describe', 'xit', 'xtest', 'xdescribe', 'fit', 'fdescribe', 'suite'].includes(root0)) {
          const last = ch[ch.length - 1] as string
          if (ch.length === 1 && ['it', 'test', 'xit', 'xtest', 'fit'].includes(root0)) c.testCases++
          if (last === 'skip' || root0 === 'xit' || root0 === 'xtest' || root0 === 'xdescribe') c.skip.push({ line, text: ch.join('.') })
          if (last === 'only' || root0 === 'fit' || root0 === 'fdescribe') c.only.push({ line, text: ch.join('.') })
          if (last === 'todo' || last === 'fixme') c.skip.push({ line, text: ch.join('.') })
        }
        break
      }
      case ts.SyntaxKind.VariableDeclaration: {
        const n = node as ts.VariableDeclaration
        if (ts.isIdentifier(n.name) && /^WEB_PREFERENCES$/i.test(n.name.text) && n.initializer !== undefined && ts.isObjectLiteralExpression(n.initializer)) {
          sec.webPreferences.push({ line: lineOf(sf, n.getStart(sf)), text: `${n.name.text}: ${prefsText(n.initializer, sf)}` })
        }
        if (file.path.endsWith('electron/main/ipc/registry.ts') && ts.isIdentifier(n.name) && n.name.text === 'HANDLERS' && n.initializer !== undefined && ts.isObjectLiteralExpression(n.initializer)) {
          for (const p of n.initializer.properties) {
            if (ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p)) {
              const channel = ts.isIdentifier(p.name) || ts.isStringLiteralLike(p.name) ? p.name.text : '(dynamic)'
              sec.registryHandlers.push({ line: lineOf(sf, p.getStart(sf)), channel, validated: validates(p) })
            }
          }
        }
        break
      }
      default:
        break
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)

  // Comment text: the counters read it, and the line classes need it.
  const masked = text.split('')
  for (const r of comments.values()) {
    const body = text.slice(r.pos, r.end)
    const line = lineOf(sf, r.pos)
    const dir = COMMENT_DIRECTIVE.exec(body)
    if (dir !== null) {
      const which = dir[1] as string
      const rest = (dir[2] as string).replace(/\*\/\s*$/, '').trim()
      const hit = { line }
      if (which === 'ignore') c.tsIgnore.push(hit)
      else if (which === 'expect-error') c.tsExpectError.push(hit)
      else c.tsNocheck.push(hit)
      if (rest === '' || rest === ':') facts.noReason.push({ line, text: `@ts-${which}` })
    }
    const dis = ESLINT_DISABLE.exec(body)
    if (dis !== null && !/eslint-enable/.test(body)) {
      c.eslintDisable.push({ line })
      if (!/\s--\s+\S/.test(dis[2] as string)) facts.noReason.push({ line, text: 'eslint-disable' })
    }
    // A comment line is counted once for each marker it holds.
    const bodyLines = body.split('\n')
    for (let i = 0; i < bodyLines.length; i++) {
      const l = bodyLines[i] as string
      if (/\bTODO\b/.test(l)) c.todo.push({ line: line + i })
      if (/\bFIXME\b/.test(l)) c.fixme.push({ line: line + i })
    }
    for (let i = r.pos; i < r.end; i++) {
      if (masked[i] !== '\n') masked[i] = ' '
    }
  }
  const origLines = text.split('\n')
  const maskedLines = masked.join('').split('\n')
  const total = origLines.length > 0 && origLines[origLines.length - 1] === '' ? origLines.length - 1 : origLines.length
  facts.lines = total
  for (let i = 0; i < total; i++) {
    const o = (origLines[i] as string).trim()
    const m = (maskedLines[i] as string).trim()
    if (o === '') facts.blankLines++
    else if (m === '') facts.commentLines++
    else facts.codeLines++
  }
  return facts
}
