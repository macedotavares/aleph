// Finds the saves a window runs after a pause, and whether what holds them
// joins the hand-over (`src/lib/hand-over.ts`), by reading the source with the
// TypeScript parser. Nothing lists the editors, so a new one is found too.
//
// A timer is setTimeout, setInterval, requestIdleCallback, or a function of
// ours that hands one of its parameters to one of those (`afterPause`, a
// debounce). It saves when its callback, or a function the callback reaches in
// any file, calls one of these:
//
//   - a channel `electron/main/services/activity-channels.ts` does not class
//     as a read, or one it does not know;
//   - a method of the preload's bridge that carries something to the main
//     process (it takes an argument and its name is no read's);
//   - `localStorage`'s setItem or removeItem;
//   - a parameter, a prop or a ref the file fills from outside, named for a
//     save (`onSave`, `commit`, `saveRef`).
//
// What the check cannot see is listed in `hand-over-joined.test.ts`.

import ts from 'typescript'
import { posix } from 'node:path'

/** What joins the hand-over: the registry, its hook, and the two hooks that join for their caller. */
export const JOINERS = ['joinHandOver', 'useHandOver', 'useSaveOnLeave', 'useSaveOnUnmount']

const TIMERS = new Set(['setTimeout', 'setInterval', 'requestIdleCallback'])
const GLOBALS = new Set(['window', 'globalThis', 'self'])
/** A bridge method that only asks, listens, shows or reports: it keeps nothing the person typed. */
const BRIDGE_READ = /^(on|get|read|is|list|take|search|open|reveal|report)([A-Z]|$)/
/** What a data service is held as: `localDataService`, `this.raw`, `service`. */
const SERVICE = /service|^(this\.)?raw$/i
/** A callback from outside that its name says saves. */
const SAVE_NAME = /^(on)?(save|commit|persist|write|rename|store|flush|submit)([A-Z]|$)|(Save|Commit|Persist|Write)(Ref)?$/

export interface Writes {
  /** The channels that change nothing the person made. */
  readChannels: ReadonlySet<string>
  /** Every channel the main process classes, read or not. */
  channels: ReadonlySet<string>
  /** The bridge methods that write. */
  bridge: ReadonlySet<string>
}

export interface TimedSave {
  file: string
  line: number
  /** The top-level function or class that holds the timer. */
  unit: string
  /** The calls from the timer to the write. */
  path: string
  joined: boolean
}

type Fn = ts.FunctionLikeDeclaration

interface Source {
  path: string
  ast: ts.SourceFile
  /** Each imported name, with the file it comes from; `*` for a namespace. */
  imports: Map<string, { from: string; name: string }>
  reexports: Array<{ from: string; name: string | null; as: string | null }>
}

const parse = (path: string, text: string): ts.SourceFile =>
  ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)

function walk(node: ts.Node, visit: (n: ts.Node) => void): void {
  visit(node)
  ts.forEachChild(node, (child) => {
    walk(child, visit)
  })
}

/** The channel table as `activity-channels.ts` writes it, and the preload's bridge. */
export function writesFrom(channelsSource: string, preloadSource: string): Writes {
  const channels = new Set<string>()
  const readChannels = new Set<string>()
  walk(parse('channels.ts', channelsSource), (n) => {
    if (!ts.isVariableDeclaration(n) || n.name.getText() !== 'CHANNELS' || !n.initializer) return
    if (!ts.isObjectLiteralExpression(n.initializer)) return
    for (const p of n.initializer.properties) {
      if (!ts.isPropertyAssignment(p)) continue
      const name = p.name.getText().replace(/['"]/g, '')
      channels.add(name)
      if (p.initializer.getText() === 'READ') readChannels.add(name)
    }
  })
  const bridge = new Set<string>()
  walk(parse('preload.ts', preloadSource), (n) => {
    const fn = ts.isMethodDeclaration(n) ? n : ts.isPropertyAssignment(n) && ts.isArrowFunction(n.initializer) ? n.initializer : null
    if (fn === null || fn.parameters.length === 0) return
    const name = (n as ts.MethodDeclaration).name.getText()
    // `invoke` and `invokeMany` carry a channel, which is classed on its own.
    if (!name.startsWith('invoke') && !BRIDGE_READ.test(name)) bridge.add(name)
  })
  return { channels, readChannels, bridge }
}

class Project {
  private readonly sources = new Map<string, Source>()
  /** The methods of the data services, followed by name: the services are passed around. */
  private readonly serviceMethods = new Map<string, Fn[]>()
  private readonly edgesOf = new Map<ts.Node, { write: string | null; calls: Array<{ fn: Fn; name: string }> }>()

  constructor(
    files: ReadonlyMap<string, string>,
    private readonly writes: Writes,
  ) {
    for (const [path, text] of files) this.sources.set(path, this.read(path, text))
    for (const source of this.sources.values()) {
      if (!source.path.startsWith('services/')) continue
      walk(source.ast, (n) => {
        if (!ts.isMethodDeclaration(n) || !ts.isClassLike(n.parent)) return
        const name = n.name.getText()
        this.serviceMethods.set(name, [...(this.serviceMethods.get(name) ?? []), n])
      })
    }
  }

  all(): Source[] {
    return [...this.sources.values()]
  }

  private read(path: string, text: string): Source {
    const ast = parse(path, text)
    const imports: Source['imports'] = new Map()
    const reexports: Source['reexports'] = []
    const target = (spec: ts.Expression | undefined): string | null => {
      if (spec === undefined || !ts.isStringLiteral(spec) || !spec.text.startsWith('.')) return null
      return posix.join(posix.dirname(path), spec.text).replace(/\.js$/, '')
    }
    for (const statement of ast.statements) {
      if (ts.isImportDeclaration(statement)) {
        const from = target(statement.moduleSpecifier)
        const clause = statement.importClause
        if (from === null || clause === undefined) continue
        if (clause.name) imports.set(clause.name.text, { from, name: 'default' })
        const bindings = clause.namedBindings
        if (bindings && ts.isNamespaceImport(bindings)) imports.set(bindings.name.text, { from, name: '*' })
        else if (bindings) {
          for (const e of bindings.elements) imports.set(e.name.text, { from, name: (e.propertyName ?? e.name).text })
        }
      } else if (ts.isExportDeclaration(statement)) {
        const from = target(statement.moduleSpecifier)
        if (from === null) continue
        const clause = statement.exportClause
        if (clause === undefined) reexports.push({ from, name: null, as: null })
        else if (ts.isNamedExports(clause)) {
          for (const e of clause.elements) reexports.push({ from, name: (e.propertyName ?? e.name).text, as: e.name.text })
        }
      }
    }
    return { path, ast, imports, reexports }
  }

  private module(from: string): Source | undefined {
    return this.sources.get(`${from}.ts`) ?? this.sources.get(`${from}.tsx`) ?? this.sources.get(`${from}/index.ts`)
  }

  private sourceOf(node: ts.Node): Source {
    const source = this.sources.get(node.getSourceFile().fileName)
    if (source === undefined) throw new Error(`unknown file ${node.getSourceFile().fileName}`)
    return source
  }

  /** The declaration `name` stands for where `at` is: the nearest scope's, else an import's. */
  private declared(name: string, at: ts.Node): ts.Node | null {
    for (const scope of upFrom(at)) {
      if (ts.isFunctionLike(scope)) {
        for (const p of scope.parameters) if (binds(p.name, name)) return p
      }
      if (!ts.isBlock(scope) && !ts.isSourceFile(scope)) continue
      for (const s of scope.statements) {
        if (ts.isFunctionDeclaration(s) && s.name?.text === name) return s
        if (ts.isClassDeclaration(s) && s.name?.text === name) return s
        if (!ts.isVariableStatement(s)) continue
        for (const d of s.declarationList.declarations) if (binds(d.name, name)) return d
      }
    }
    const imported = this.sourceOf(at).imports.get(name)
    return imported === undefined || imported.name === '*' ? null : this.exported(imported.from, imported.name)
  }

  private exported(from: string, name: string, seen = new Set<string>()): ts.Node | null {
    const source = this.module(from)
    if (source === undefined || seen.has(`${source.path} ${name}`)) return null
    seen.add(`${source.path} ${name}`)
    for (const s of source.ast.statements) {
      if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name?.text === name) return s
      if (!ts.isVariableStatement(s)) continue
      for (const d of s.declarationList.declarations) if (binds(d.name, name)) return d
    }
    for (const r of source.reexports) {
      if (r.name !== null && r.as !== name) continue
      const found = this.exported(r.from, r.name ?? name, seen)
      if (found !== null) return found
    }
    return null
  }

  /** The functions an expression stands for, a ref's `.current` and `useCallback` seen through. */
  functions(expression: ts.Node, seen = new Set<ts.Node>()): Fn[] {
    if (seen.has(expression)) return []
    seen.add(expression)
    const e = expression
    if (ts.isArrowFunction(e) || ts.isFunctionExpression(e) || ts.isFunctionDeclaration(e) || ts.isMethodDeclaration(e)) return [e]
    if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e)) return this.functions(e.expression, seen)
    if (ts.isVariableDeclaration(e)) {
      return e.initializer && ts.isIdentifier(e.name) ? this.functions(e.initializer, seen) : []
    }
    if (ts.isCallExpression(e)) {
      const hook = e.expression.getText()
      const first = e.arguments[0]
      return first && /^use(Callback|Memo|Ref|EffectEvent)$/.test(hook) ? this.functions(first, seen) : []
    }
    if (ts.isIdentifier(e)) {
      const found = this.declared(e.text, e)
      return found === null ? [] : this.functions(found, seen)
    }
    if (!ts.isPropertyAccessExpression(e)) return []
    const name = e.name.text
    const receiver = e.expression
    if (name === 'current' && ts.isIdentifier(receiver)) return this.refValues(receiver, seen)
    if (receiver.kind === ts.SyntaxKind.ThisKeyword) return this.method(enclosingClass(e), name)
    if (ts.isIdentifier(receiver)) {
      const imported = this.sourceOf(e).imports.get(receiver.text)
      if (imported?.name === '*') {
        const found = this.exported(imported.from, name)
        return found === null ? [] : this.functions(found, seen)
      }
      const found = this.declared(receiver.text, receiver)
      const value = found && ts.isVariableDeclaration(found) ? found.initializer : undefined
      // A service written as an object (`publishedDataService`).
      if (value && ts.isObjectLiteralExpression(value)) {
        return value.properties.flatMap((p) => {
          if (p.name?.getText() !== name) return []
          if (ts.isShorthandPropertyAssignment(p)) return this.functions(p.name, seen)
          return this.functions(ts.isPropertyAssignment(p) ? p.initializer : p, seen)
        })
      }
      if (value && ts.isNewExpression(value)) {
        const made = value.expression
        const cls = ts.isIdentifier(made) ? this.declared(made.text, made) : null
        if (cls && ts.isClassDeclaration(cls)) return this.method(cls, name)
      }
    }
    return SERVICE.test(receiver.getText()) ? (this.serviceMethods.get(name) ?? []) : []
  }

  private method(cls: ts.ClassLikeDeclaration | null, name: string): Fn[] {
    if (cls === null) return []
    return cls.members.filter((m): m is ts.MethodDeclaration => ts.isMethodDeclaration(m) && m.name.getText() === name)
  }

  /** What a ref holds: what it was made with, and what the file puts in its `current`. */
  private refValues(ref: ts.Identifier, seen: Set<ts.Node>): Fn[] {
    const declaration = this.declared(ref.text, ref)
    const found = declaration ? this.functions(declaration, seen) : []
    walk(ref.getSourceFile(), (n) => {
      if (!ts.isBinaryExpression(n) || n.operatorToken.kind !== ts.SyntaxKind.EqualsToken) return
      if (n.left.getText() === `${ref.text}.current`) found.push(...this.functions(n.right, seen))
    })
    return found
  }

  /** The write a call makes itself, or null. */
  private directWrite(call: ts.CallExpression): string | null {
    const callee = call.expression
    const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : null
    if (name === null) return null
    const channel = call.arguments[0]
    if (name.startsWith('invoke') && channel && ts.isStringLiteral(channel)) {
      const { channels, readChannels } = this.writes
      // A channel of its own name (`aleph:…`) is the bridge's, classed below.
      if (channel.text.includes(':')) return null
      return channels.has(channel.text) && readChannels.has(channel.text) ? null : channel.text
    }
    if (ts.isPropertyAccessExpression(callee)) {
      const receiver = callee.expression.getText()
      if (/^(window\.aleph|bridgeOrNone\(\))$/.test(receiver)) return this.writes.bridge.has(name) ? `window.aleph.${name}` : null
      if (/(^|\.)localStorage$/.test(receiver) && /^(set|remove)Item$/.test(name)) return `localStorage.${name}`
    }
    // From outside: a parameter, a prop or a ref this file never fills.
    const isRef = name === 'current' && ts.isPropertyAccessExpression(callee)
    const said = isRef ? callee.expression.getText().replace(/^.*\./, '') : name
    if (!SAVE_NAME.test(said) || this.functions(callee).length > 0) return null
    if (ts.isIdentifier(callee)) {
      const found = this.declared(callee.text, callee)
      return found && (ts.isParameter(found) || ts.isVariableDeclaration(found)) ? `${said} (passed in)` : null
    }
    // A method of some other object is that object's own; a prop or a ref is passed in.
    const passed = isRef || (ts.isPropertyAccessExpression(callee) && /^(props|options|opts|args)$/.test(callee.expression.getText()))
    return passed ? `${said} (passed in)` : null
  }

  private edges(fn: ts.Node): { write: string | null; calls: Array<{ fn: Fn; name: string }> } {
    const known = this.edgesOf.get(fn)
    if (known) return known
    let write: string | null = null
    const calls: Array<{ fn: Fn; name: string }> = []
    const follow = (target: ts.Expression) => {
      const name = ts.isPropertyAccessExpression(target) ? target.name.text : ts.isIdentifier(target) ? target.text : ''
      for (const next of this.functions(target)) calls.push({ fn: next, name })
    }
    walk(fn, (n) => {
      if (!ts.isCallExpression(n)) return
      write ??= this.directWrite(n)
      follow(n.expression)
      // A function handed on by name: `.then(save)`.
      for (const a of n.arguments) if (ts.isIdentifier(a)) follow(a)
    })
    const result = { write, calls }
    this.edgesOf.set(fn, result)
    return result
  }

  /** The shortest way from a delayed callback to a write, or null. */
  writePath(callback: ts.Expression | ts.FunctionLikeDeclaration): string | null {
    const name = ts.isIdentifier(callback) ? callback.text : null
    const queue: Array<{ fn: Fn; path: string[] }> = this.functions(callback).map((fn) => ({ fn, path: name ? [name] : [] }))
    // A callback passed in: `setTimeout(onSave, 300)`.
    if (queue.length === 0 && name !== null && SAVE_NAME.test(name)) return `${name} (passed in)`
    const seen = new Set<ts.Node>(queue.map((q) => q.fn))
    for (const { fn, path } of queue) {
      const { write, calls } = this.edges(fn)
      if (write !== null) return [...path, write].join(' -> ')
      for (const call of calls) {
        if (seen.has(call.fn)) continue
        seen.add(call.fn)
        queue.push({ fn: call.fn, path: call.name ? [...path, call.name] : path })
      }
    }
    return null
  }

  /** The functions of ours that are timers, each with the parameters it delays. */
  timers(): Map<ts.Node, Set<number>> {
    const helpers = new Map<ts.Node, Set<number>>()
    // Twice, for a helper built on a helper.
    for (let round = 0; round < 2; round++) {
      for (const source of this.sources.values()) {
        walk(source.ast, (n) => {
          if (!ts.isCallExpression(n)) return
          for (const delayed of this.delayed(n, helpers)) {
            const used = new Set<string>()
            walk(delayed, (inner) => {
              if (ts.isCallExpression(inner) && ts.isIdentifier(inner.expression)) used.add(inner.expression.text)
            })
            if (ts.isIdentifier(delayed)) used.add(delayed.text)
            for (const scope of upFrom(n)) {
              if (!ts.isFunctionLike(scope)) continue
              scope.parameters.forEach((p, i) => {
                if (ts.isIdentifier(p.name) && used.has(p.name.text)) {
                  helpers.set(scope, (helpers.get(scope) ?? new Set<number>()).add(i))
                }
              })
            }
          }
        })
      }
    }
    return helpers
  }

  /** The callbacks a call runs later: none for a call that is no timer. */
  delayed(call: ts.CallExpression, helpers: ReadonlyMap<ts.Node, Set<number>>): ts.Expression[] {
    const callee = call.expression
    const global = ts.isPropertyAccessExpression(callee) && GLOBALS.has(callee.expression.getText())
    const name = ts.isIdentifier(callee) ? callee.text : global ? callee.name.text : null
    if (name !== null && TIMERS.has(name)) return call.arguments.slice(0, 1)
    return this.functions(callee).flatMap((fn) => [...(helpers.get(fn) ?? [])].flatMap((i) => call.arguments[i] ?? []))
  }
}

/** `node` and everything around it, out to its file. */
function* upFrom(node: ts.Node): Generator<ts.Node> {
  let at = node
  for (;;) {
    yield at
    if (ts.isSourceFile(at)) return
    at = at.parent
  }
}

function binds(name: ts.BindingName, wanted: string): boolean {
  if (ts.isIdentifier(name)) return name.text === wanted
  return name.elements.some((e) => !ts.isOmittedExpression(e) && binds(e.name, wanted))
}

function enclosingClass(node: ts.Node): ts.ClassLikeDeclaration | null {
  for (const at of upFrom(node)) if (ts.isClassLike(at)) return at
  return null
}

/**
 * What a timer waits on: a pause made as a promise (`new Promise((r) =>
 * setTimeout(r, ms))`) delays the rest of the function that awaits it.
 */
function afterSleep(call: ts.CallExpression, callback: ts.Expression): ts.FunctionLikeDeclaration | null {
  let executor = false
  for (const at of upFrom(call)) {
    if (ts.isNewExpression(at) && at.expression.getText() === 'Promise') executor = true
    else if (executor && ts.isFunctionLike(at)) {
      const delays = ts.isIdentifier(callback) && ts.canHaveModifiers(at) && ts.getModifiers(at)?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) === true
      return delays ? (at as ts.FunctionLikeDeclaration) : null
    }
  }
  return null
}

/** The top-level statement that holds `node`, and its name. */
function topLevel(node: ts.Node): { statement: ts.Node; name: string } {
  let at = node
  while (!ts.isSourceFile(at.parent)) at = at.parent
  const declaration = ts.isVariableStatement(at) ? at.declarationList.declarations[0] : at
  const named = declaration && 'name' in declaration ? (declaration.name as ts.Node | undefined) : undefined
  return { statement: at, name: named ? named.getText() : '(module)' }
}

/** Whether the unit joins, itself or through a unit of its file that uses it. */
function joins(unit: { statement: ts.Node; name: string }): boolean {
  const calls = (statement: ts.Node) => {
    let found = false
    walk(statement, (n) => {
      if (ts.isCallExpression(n) && JOINERS.includes(n.expression.getText())) found = true
    })
    return found
  }
  if (calls(unit.statement)) return true
  const file = unit.statement.getSourceFile()
  return file.statements.some((statement) => {
    if (statement === unit.statement || !calls(statement)) return false
    let uses = false
    walk(statement, (n) => {
      if (ts.isIdentifier(n) && n.text === unit.name) uses = true
    })
    return uses
  })
}

/** Every timer in `files` (path from src → text) whose callback writes. */
export function timedSaves(files: ReadonlyMap<string, string>, writes: Writes): TimedSave[] {
  const project = new Project(files, writes)
  const helpers = project.timers()
  const found: TimedSave[] = []
  for (const source of project.all()) {
    walk(source.ast, (n) => {
      if (!ts.isCallExpression(n)) return
      for (const callback of project.delayed(n, helpers)) {
        const path = project.writePath(afterSleep(n, callback) ?? callback)
        if (path === null) continue
        const unit = topLevel(n)
        const line = source.ast.getLineAndCharacterOfPosition(n.getStart()).line + 1
        found.push({ file: source.path, line, unit: unit.name, path, joined: joins(unit) })
      }
    })
  }
  return found
}
