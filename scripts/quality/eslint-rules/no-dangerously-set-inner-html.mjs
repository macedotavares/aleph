// React's `dangerouslySetInnerHTML` is `innerHTML` with a longer name: text
// from a note or a web page that reaches it runs as markup. The few sinks
// Aleph has take HTML built by render-links.ts, which escapes every text and
// attribute; each is frozen in eslint-suppressions.json until it has a
// checked helper of its own. `no-unsanitized` covers the `innerHTML` property
// and `insertAdjacentHTML`; this covers the JSX attribute it does not.

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'No dangerouslySetInnerHTML.' },
    schema: [],
    messages: { html: 'dangerouslySetInnerHTML puts text in as markup. Render it as React nodes, or pass it through the one checked builder.' },
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type === 'JSXIdentifier' && node.name.name === 'dangerouslySetInnerHTML') context.report({ node, messageId: 'html' })
      },
    }
  },
}
