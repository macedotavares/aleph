import { Node, mergeAttributes, ReactNodeViewRenderer } from '@tiptap/react'
import { OutlineItemView } from './OutlineItemView.js'

export const OutlineItemNode = Node.create({
  name: 'outlineItem',
  group: 'block',
  content: 'paragraph outlineItem*',
  defining: true,

  addAttributes() {
    return {
      blockId: { default: '' },
      placementId: { default: '' },
      parentBlockId: { default: '' },
      position: { default: 0 },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="outline-item"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'outline-item' }), 0]
  },

  addNodeView() {
    return ReactNodeViewRenderer(OutlineItemView)
  },
})
