// Preparing a statement costs time and native memory, and the memory goes
// back only when the statement is collected, which waits for the event loop
// (electron/main/db/statements.ts, 2026-10-05: 3.3 GB at 100,000 blocks).
// Code that runs per row prepares through `statement(db, sql)`. This rule
// flags `.prepare()` inside a loop, or inside the callback of an array method
// that is one (`forEach`, `map` and the rest). The list a `for...of` or
// `for...in` walks, and a `for` loop's first clause, run once: a `.prepare()`
// there is not per row.

const LOOPS = new Set(['ForStatement', 'ForInStatement', 'ForOfStatement', 'WhileStatement', 'DoWhileStatement'])
const FUNCTIONS = new Set(['FunctionExpression', 'ArrowFunctionExpression', 'FunctionDeclaration'])
const ITERATORS = new Set(['forEach', 'map', 'filter', 'reduce', 'reduceRight', 'flatMap', 'some', 'every', 'find', 'findIndex', 'findLast', 'findLastIndex'])

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'No .prepare() inside a loop.' },
    schema: [],
    messages: { loop: 'Prepare once per SQL text through statement(db, sql) (electron/main/db/statements.ts). A loop body holds no .prepare().' },
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee
        if (callee.type !== 'MemberExpression' || callee.property.type !== 'Identifier' || callee.property.name !== 'prepare') return
        const ancestors = context.sourceCode.getAncestors(node)
        for (let i = ancestors.length - 1; i >= 0; i--) {
          const a = ancestors[i]
          if (LOOPS.has(a.type)) {
            const inside = ancestors[i + 1] ?? node
            const runsOnce =
              ((a.type === 'ForOfStatement' || a.type === 'ForInStatement') && inside === a.right) || (a.type === 'ForStatement' && inside === a.init)
            if (runsOnce) continue
            context.report({ node, messageId: 'loop' })
            return
          }
          if (FUNCTIONS.has(a.type)) {
            // A function is a loop body only when an array method calls it for each item.
            const parent = ancestors[i - 1]
            const iterated =
              parent?.type === 'CallExpression' &&
              parent.arguments.includes(a) &&
              parent.callee.type === 'MemberExpression' &&
              parent.callee.property.type === 'Identifier' &&
              ITERATORS.has(parent.callee.property.name)
            if (iterated) {
              context.report({ node, messageId: 'loop' })
              return
            }
            return
          }
        }
      },
    }
  },
}
