// SQL is text the database parses. Text built from a template literal that
// holds an expression, or from a `+`, is the shape an injection takes, and the
// shape a statement cache cannot reuse. Bind values with `?` instead.
//
// Building text is allowed when every part is checked before the text exists
// (CH3, 2026-12-08). The rule reads the parts through the TypeScript checker,
// so an import, a type and a function in another file are followed. A part is
// checked when it is:
//   - a string or number literal, or a template, a `+`, a `??` or a choice
//     between checked parts (`cond ? ' AND id IN (...)' : ''`);
//   - an expression the compiler types as literals (`'blocks' | 'placements'`,
//     the type of `const TABLE = 'blocks'`) or as a number or boolean: the code
//     fixes the value, or its shape cannot hold SQL;
//   - a `const` whose initializer is checked, in this file or another;
//   - a call to `placeholders(n)` or `quoteIdent(name)` (electron/main/db/sql.ts),
//     which check their argument when they run: a list of `?` sized by an
//     array, a table or column name that is a plain identifier;
//   - a call to a function whose every `return` is checked when its parameters
//     are, given arguments that are checked (the trigger builders:
//     `block('NEW.block_id')`; `ownFieldsBelowArm('held')`);
//   - a string method (`toUpperCase`, `slice`, `replace`...) of a checked part
//     with checked arguments, and `.join(sep)` of a list of checked parts: an
//     array literal of them, or `items.map(callback)` whose callback returns
//     one, with its own parameter named only inside a checking helper
//     (`cols.map(() => '?')`, `cols.map((c) => `${quoteIdent(c)} = ?`)`).
// Anything else is built from data the rule cannot see, and is reported.
//
// The SQL is the first argument of `.prepare()` and `.exec()`, and the second
// of `statement(db, sql)` (electron/main/db/statements.ts).

import ts from 'typescript'

const CHECKING_HELPERS = new Set(['placeholders', 'quoteIdent'])
const STRING_METHODS = new Set(['toUpperCase', 'toLowerCase', 'slice', 'replace', 'replaceAll', 'trim', 'concat'])
// A chain of identifiers, initializers and calls longer than this is not followed (a loop in the code, or too deep to review).
const DEPTH = 10
// String and Any are absent: only a type that names its values, or a number or a boolean, proves a part.
const FIXED =
  ts.TypeFlags.StringLiteral | ts.TypeFlags.NumberLiteral | ts.TypeFlags.BooleanLiteral | ts.TypeFlags.BigIntLiteral | ts.TypeFlags.Number | ts.TypeFlags.Boolean | ts.TypeFlags.BigInt

/** The checker's view of one rule run. `env` maps a parameter's symbol to whether the call's argument was checked. */
function makeChecker(checker) {
  const typedFixed = (node) => {
    const type = checker.getTypeAtLocation(node)
    return (type.isUnion() ? type.types : [type]).every((t) => (t.flags & FIXED) !== 0)
  }

  const declarationOf = (node) => {
    let symbol = checker.getSymbolAtLocation(node)
    if (symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0) symbol = checker.getAliasedSymbol(symbol)
    return { symbol, declaration: symbol?.valueDeclaration }
  }

  /** The `return` arguments of a function, not those of functions inside it; undefined when one returns nothing. */
  const returnsOf = (fn) => {
    if (fn.body === undefined) return []
    if (!ts.isBlock(fn.body)) return [fn.body]
    const found = []
    let valueless = false
    const walk = (n) => {
      if (ts.isFunctionLike(n)) return
      if (ts.isReturnStatement(n)) {
        if (n.expression === undefined) valueless = true
        else found.push(n.expression)
        return
      }
      ts.forEachChild(n, walk)
    }
    ts.forEachChild(fn.body, walk)
    return valueless ? [] : found
  }

  const safe = (node, env, depth) => {
    if (depth > DEPTH) return false
    if (ts.isStringLiteralLike(node) || ts.isNumericLiteral(node)) return true
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node) || ts.isSatisfiesExpression(node)) return safe(node.expression, env, depth)
    if (ts.isTemplateExpression(node)) return node.templateSpans.every((s) => safe(s.expression, env, depth))
    if (ts.isConditionalExpression(node)) return safe(node.whenTrue, env, depth) && safe(node.whenFalse, env, depth)
    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind
      if (op === ts.SyntaxKind.PlusToken || op === ts.SyntaxKind.QuestionQuestionToken) return safe(node.left, env, depth) && safe(node.right, env, depth)
      return typedFixed(node)
    }
    if (ts.isArrayLiteralExpression(node)) return node.elements.every((e) => safe(e, env, depth))
    if (ts.isIdentifier(node)) return safeIdentifier(node, env, depth)
    if (ts.isCallExpression(node)) return safeCall(node, env, depth)
    return typedFixed(node)
  }

  const safeIdentifier = (node, env, depth) => {
    const { symbol, declaration } = declarationOf(node)
    if (symbol !== undefined && env.has(symbol)) return env.get(symbol) === true
    if (typedFixed(node)) return true
    return (
      declaration !== undefined &&
      ts.isVariableDeclaration(declaration) &&
      ts.isIdentifier(declaration.name) &&
      (ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const) !== 0 &&
      declaration.initializer !== undefined &&
      safe(declaration.initializer, env, depth + 1)
    )
  }

  /** A list whose every item is a checked part: an array literal of them, or a `map` whose callback returns one. */
  const safeList = (node, env, depth) => {
    if (depth > DEPTH) return false
    if (ts.isParenthesizedExpression(node)) return safeList(node.expression, env, depth + 1)
    if (ts.isArrayLiteralExpression(node)) return node.elements.every((e) => safe(e, env, depth + 1))
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== 'map') return false
    const callback = node.arguments[0]
    if (callback === undefined) return false
    if (ts.isIdentifier(callback)) return CHECKING_HELPERS.has(callback.text)
    if (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback)) return false
    const returns = returnsOf(callback)
    return returns.length > 0 && returns.every((r) => safe(r, env, depth + 1))
  }

  const safeCall = (node, env, depth) => {
    const callee = node.expression
    if (ts.isIdentifier(callee) && CHECKING_HELPERS.has(callee.text)) return true
    if (typedFixed(node)) return true
    if (ts.isPropertyAccessExpression(callee)) {
      if (callee.name.text === 'join') return safeList(callee.expression, env, depth + 1) && node.arguments.every((a) => safe(a, env, depth + 1))
      return STRING_METHODS.has(callee.name.text) && safe(callee.expression, env, depth + 1) && node.arguments.every((a) => safe(a, env, depth + 1))
    }
    if (!ts.isIdentifier(callee)) return false
    const { declaration } = declarationOf(callee)
    let fn
    if (declaration !== undefined && ts.isFunctionDeclaration(declaration)) fn = declaration
    else if (declaration !== undefined && ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined && (ts.isArrowFunction(declaration.initializer) || ts.isFunctionExpression(declaration.initializer))) fn = declaration.initializer
    if (fn === undefined || node.arguments.length > fn.parameters.length) return false
    const inner = new Map(env)
    fn.parameters.forEach((param, i) => {
      if (!ts.isIdentifier(param.name)) return
      const symbol = checker.getSymbolAtLocation(param.name)
      if (symbol === undefined) return
      const arg = node.arguments[i]
      inner.set(symbol, arg === undefined ? param.initializer !== undefined && safe(param.initializer, env, depth + 1) : safe(arg, env, depth + 1))
    })
    const returns = returnsOf(fn)
    return returns.length > 0 && returns.every((r) => safe(r, inner, depth + 1))
  }

  return (node) => safe(node, new Map(), 0)
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'SQL text is built only from checked parts: literals, typed constants, placeholders(n), quoteIdent(name) and builders of those.' },
    schema: [],
    messages: { built: 'SQL built from a part nothing checks. Bind a value with ?, or pass a list of ? through placeholders(n) and a name through quoteIdent(name) (electron/main/db/sql.ts).' },
  },
  create(context) {
    const services = context.sourceCode.parserServices
    const typed = services?.program != null && services.esTreeNodeToTSNodeMap != null
    const isChecked = typed ? makeChecker(services.program.getTypeChecker()) : () => false

    /** SQL text made at run time: a template with an expression in it, or a `+`, that holds a part nothing checked. */
    const built = (node) => {
      if (node === undefined) return false
      const dynamic = (node.type === 'TemplateLiteral' && node.expressions.length > 0) || (node.type === 'BinaryExpression' && node.operator === '+')
      if (!dynamic) return false
      if (!typed) return node.type === 'TemplateLiteral' || !staticOnly(node)
      return !isChecked(services.esTreeNodeToTSNodeMap.get(node))
    }
    return {
      CallExpression(node) {
        const callee = node.callee
        if (callee.type === 'MemberExpression' && callee.property.type === 'Identifier' && (callee.property.name === 'prepare' || callee.property.name === 'exec')) {
          if (built(node.arguments[0])) context.report({ node, messageId: 'built' })
        } else if (callee.type === 'Identifier' && callee.name === 'statement') {
          if (built(node.arguments[1])) context.report({ node, messageId: 'built' })
        }
      },
    }
  },
}

/** Without type information, only literals joined with `+` or chosen by a condition are checked. */
function staticOnly(node) {
  if (node.type === 'Literal') return typeof node.value === 'string'
  if (node.type === 'TemplateLiteral') return node.expressions.length === 0
  if (node.type === 'BinaryExpression') return node.operator === '+' && staticOnly(node.left) && staticOnly(node.right)
  if (node.type === 'ConditionalExpression') return staticOnly(node.consequent) && staticOnly(node.alternate)
  return false
}
