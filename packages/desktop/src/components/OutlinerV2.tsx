import { useCallback, useEffect, useState } from 'react'
import { useEditor, EditorContent, Node, Extension } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import type { JSONContent } from '@tiptap/react'
import { OutlineItemNode } from './OutlineItemNode.js'
import { loadOutlinerDoc } from './outlinerLoad.js'
import { localDataService } from '../services/local-data-service.js'
import {
  handleEnterKey,
  handleTabKey,
  handleShiftTabKey,
  handleBackspaceKey,
} from './outlinerCommands.js'
import '../styles/outliner.css'

// Custom document node: only allows outlineItems at the top level
const OutlinerDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: 'outlineItem+',
})

// Keyboard shortcuts that delegate to async command handlers
const OutlinerKeyboard = Extension.create({
  name: 'outlinerKeyboard',
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      Enter: () => {
        handleEnterKey(this.editor).catch(console.error)
        return true
      },
      Tab: () => {
        handleTabKey(this.editor).catch(console.error)
        return true
      },
      'Shift-Tab': () => {
        handleShiftTabKey(this.editor).catch(console.error)
        return true
      },
      Backspace: () => {
        // Only intercept if we're going to handle it (paragraph is empty)
        const editor = this.editor
        const { $from } = editor.state.selection
        for (let d = $from.depth; d >= 0; d--) {
          if ($from.node(d).type.name === 'outlineItem') {
            const item = $from.node(d)
            const paragraph = item.firstChild
            if (paragraph && paragraph.textContent.length === 0) {
              handleBackspaceKey(editor).catch(console.error)
              return true
            }
            break
          }
        }
        return false
      },
    }
  },
})

interface OutlinerEditorProps {
  rootId: string
  initialDoc: JSONContent
}

function OutlinerEditor({ initialDoc }: OutlinerEditorProps) {
  const editor = useEditor({
    extensions: [
      OutlinerDocument,
      StarterKit.configure({
        document: false,
        blockquote: false,
        bulletList: false,
        codeBlock: false,
        hardBreak: false,
        heading: false,
        horizontalRule: false,
        listItem: false,
        orderedList: false,
        strike: false,
        bold: false,
        italic: false,
        code: false,
      }),
      OutlineItemNode,
      OutlinerKeyboard,
    ],
    content: initialDoc,
    editorProps: {
      attributes: { spellcheck: 'false' },
    },
  })

  if (!editor) return null

  return <EditorContent editor={editor} />
}

interface OutlinerV2Props {
  rootId: string
}

export function OutlinerV2({ rootId }: OutlinerV2Props) {
  const [doc, setDoc] = useState<JSONContent | null | 'empty'>('empty')

  const load = useCallback(() => {
    loadOutlinerDoc(rootId).then((loaded) => {
      setDoc(loaded ?? null)
    })
  }, [rootId])

  useEffect(() => {
    load()
  }, [load])

  const handleCreateFirst = useCallback(async () => {
    await localDataService.createBlock('', null, rootId, 1000)
    load()
  }, [rootId, load])

  // Still loading
  if (doc === 'empty') return null

  // No blocks yet
  if (doc === null) {
    return (
      <div
        onClick={handleCreateFirst}
        style={{ color: '#ccc', cursor: 'text', padding: '2px 0 2px 24px', userSelect: 'none' }}
      >
        Click to start writing…
      </div>
    )
  }

  return <OutlinerEditor rootId={rootId} initialDoc={doc} />
}
