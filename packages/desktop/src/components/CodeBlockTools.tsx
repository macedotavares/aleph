import { useEffect, useRef, useState, type RefObject } from 'react'
import { CODE_LANGUAGES, headerLanguage } from '@aleph/shared'
import { ContextMenu } from './ContextMenu.js'
import { Icon } from './Icon.js'
import { serializeEditorDOM } from '../lib/editor-dom.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import type { CodeBlockLanguage } from '../hooks/useCodeBlock.js'
import { setCodeLanguage } from '../services/code-block.js'

/** How long the copy button shows its tick. */
const COPIED_MS = 1200

interface CodeBlockToolsProps {
  blockId: string
  header: string | null
  language: CodeBlockLanguage
  /** The code block's editor: the copy takes its code as it is now. */
  editorRef: RefObject<HTMLElement | null>
  /** The language picker, open: the row's menu opens it too ("Language…"). */
  pickerOpen: boolean
  onPickerOpenChange: (open: boolean) => void
}

/**
 * A code block's decoration (C3, docs/plans/code-and-type.md): at its top
 * right, on hover, the language it is coloured in, which opens the picker,
 * and a button that copies the code alone.
 */
export function CodeBlockTools({ blockId, header, language, editorRef, pickerOpen, onPickerOpenChange }: CodeBlockToolsProps) {
  const { bump } = useDataVersion()
  const [copied, setCopied] = useState(false)
  const languageRef = useRef<HTMLButtonElement>(null)
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])

  // The picker opens under the language, wherever it was asked from.
  useEffect(() => {
    if (!pickerOpen) {
      setAt(null)
      return
    }
    const r = languageRef.current?.getBoundingClientRect()
    setAt(r ? { x: r.left, y: r.bottom + 4 } : null)
  }, [pickerOpen])

  const copy = () => {
    const el = editorRef.current
    if (!el) return
    void navigator.clipboard.writeText(serializeEditorDOM(el)).then(() => setCopied(true))
  }

  const named = headerLanguage(header)
  const pick = (org: string | null) => {
    onPickerOpenChange(false)
    void setCodeLanguage(blockId, header, org).then(() => bump([`block:${blockId}`]))
  }

  return (
    <div className={pickerOpen || copied ? 'code-block-tools is-shown' : 'code-block-tools'} contentEditable={false}>
      <button
        ref={languageRef}
        type="button"
        className="code-block-language"
        title="Language"
        aria-haspopup="menu"
        aria-expanded={pickerOpen}
        // The caret stays in the code.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onPickerOpenChange(!pickerOpen)}
      >
        {language.label ?? 'Plain text'}
        {language.detected && <span className="code-block-language-auto">auto</span>}
      </button>
      <button
        type="button"
        className="code-block-copy"
        title={copied ? 'Copied' : 'Copy code'}
        aria-label="Copy code"
        onMouseDown={(e) => e.preventDefault()}
        onClick={copy}
      >
        <Icon name={copied ? 'checkmark' : 'copy'} size={16} />
      </button>
      {at && (
        <ContextMenu x={at.x} y={at.y} onClose={() => onPickerOpenChange(false)} anchorRef={languageRef} className="app-menu code-language-menu">
          <div role="menu" aria-label="Language">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={named === null}
              className={named === null ? 'app-menu-item is-selected' : 'app-menu-item'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(null)}
            >
              Auto
              {named === null && <Icon name="checkmark" size={16} className="app-menu-check" />}
            </button>
            <div className="app-menu-separator" role="separator" />
            {CODE_LANGUAGES.map((lang) => {
              const selected = named !== null && lang.names.includes(named.toLowerCase())
              return (
                <button
                  key={lang.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  className={selected ? 'app-menu-item is-selected' : 'app-menu-item'}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(lang.org)}
                >
                  {lang.label}
                  {selected && <Icon name="checkmark" size={16} className="app-menu-check" />}
                </button>
              )
            })}
          </div>
        </ContextMenu>
      )}
    </div>
  )
}
