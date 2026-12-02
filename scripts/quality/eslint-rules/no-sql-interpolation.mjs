// SQL is text the database parses. Text built from a template literal that
// holds an expression, or from a `+`, is the shape an injection takes, and the
// shape a statement cache cannot reuse. Bind values with `?` instead. A name
// from the code (a table, a column) or a list of `?` is the usual reason a
// string is built: it goes through a helper that checks it, or is frozen in
// eslint-suppressions.json with the file's other findings until CH3 sweeps it.
//
// The SQL is the first argument of `.prepare()` and `.exec()`, and the second
// of `statement(db, sql)` (electron/main/db/statements.ts).

/** @param {import('estree').Node | undefined} node */
function built(node) {
  if (node === undefined) return false
  if (node.type === 'TemplateLiteral') return node.expressions.length > 0
  if (node.type === 'BinaryExpression') return node.operator === '+' && (built(node.left) || built(node.right) || isText(node.left) || isText(node.right))
  return false
}

/** @param {import('estree').Node} node */
function isText(node) {
  return node.type === 'Literal' && typeof node.value === 'string'
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'SQL text is never built from a template literal with an expression or from a concatenation.' },
    schema: [],
    messages: { built: 'SQL built from a template or a concatenation. Bind a value with ?, or pass a name through a helper that checks it.' },
  },
  create(context) {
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
