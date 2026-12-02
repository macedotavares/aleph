// A `catch` that swallows an error hides a failure. In the save and the load
// the failure is a user's text not written. So a catch does one of three
// things: it rethrows, it logs (`console.error`, `console.warn` or a
// `logger`), or it carries a comment that says why swallowing is right:
//
//   } catch {
//     // why: the file may not exist yet; the next write makes it.
//   }
//
// Aleph has no logger module. `console.error` and `console.warn` are its
// logging channels. The same holds for a promise's `.catch(() => undefined)`.

const FUNCTIONS = new Set(['FunctionExpression', 'ArrowFunctionExpression', 'FunctionDeclaration'])
const WHY = /\bwhy:/i

/** True when `node` holds a throw or a log call. A function defined inside it is left out. */
function handles(node, visitorKeys) {
  if (node === null || typeof node !== 'object') return false
  if (node.type === 'ThrowStatement') return true
  if (node.type === 'CallExpression') {
    const c = node.callee
    if (c.type === 'MemberExpression' && c.object.type === 'Identifier' && c.property.type === 'Identifier') {
      if (c.object.name === 'console' && (c.property.name === 'error' || c.property.name === 'warn')) return true
      if (c.object.name === 'logger') return true
    }
  }
  if (FUNCTIONS.has(node.type)) return false
  for (const key of visitorKeys[node.type] ?? []) {
    const child = node[key]
    if (Array.isArray(child)) {
      if (child.some((c) => handles(c, visitorKeys))) return true
    } else if (handles(child, visitorKeys)) return true
  }
  return false
}

/** A callback that does nothing: no statements, or one expression that is a bare value. */
function doesNothing(fn) {
  if (fn.body.type === 'BlockStatement') return fn.body.body.length === 0
  const b = fn.body
  return b.type === 'Literal' || (b.type === 'Identifier' && b.name === 'undefined') || b.type === 'ArrayExpression' || b.type === 'ObjectExpression'
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'A catch rethrows, logs or says why in a comment.' },
    schema: [],
    messages: {
      clause: 'This catch swallows the error. Rethrow it, log it with console.error, or write a "why:" comment inside the block.',
      callback: 'This .catch() swallows the error. Handle it, or write a "why:" comment inside the callback.',
    },
  },
  create(context) {
    const source = context.sourceCode
    const said = (node) => source.getAllComments().some((c) => c.range[0] >= node.range[0] && c.range[1] <= node.range[1] && WHY.test(c.value))
    return {
      CatchClause(node) {
        if (said(node) || handles(node.body, source.visitorKeys)) return
        context.report({ node, messageId: 'clause' })
      },
      CallExpression(node) {
        const callee = node.callee
        if (callee.type !== 'MemberExpression' || callee.property.type !== 'Identifier' || callee.property.name !== 'catch') return
        const fn = node.arguments[0]
        if (fn === undefined || !FUNCTIONS.has(fn.type)) return
        if (doesNothing(fn) && !said(fn)) context.report({ node, messageId: 'callback' })
      },
    }
  },
}
