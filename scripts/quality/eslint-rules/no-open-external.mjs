// `shell.openExternal` hands an address to the operating system. An address
// that came from a note, a pasted link or a web page must be an http(s) one,
// or `file:` and `javascript:` addresses are live. `openUrl` in
// electron/main/workspace.ts checks the scheme; the root config switches this
// rule off for that one file, and every other caller goes through it.

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'shell.openExternal is called from one checked helper only.' },
    schema: [],
    messages: { open: 'Open an address through openUrl (electron/main/workspace.ts), which checks the scheme. shell.openExternal is called nowhere else.' },
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee
        const named =
          (callee.type === 'MemberExpression' && callee.property.type === 'Identifier' && callee.property.name === 'openExternal') ||
          (callee.type === 'Identifier' && callee.name === 'openExternal')
        if (named) context.report({ node, messageId: 'open' })
      },
    }
  },
}
