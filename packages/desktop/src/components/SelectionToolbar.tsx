import { useMemo } from 'react'
import type { Emphasis } from '@aleph/shared'
import { readActions } from '../lib/action-registry.js'
import { catalogAction } from '../lib/action-catalog.js'
import { formatKeys } from '../lib/actions.js'
import { effectiveKeys } from '../lib/keymap.js'
import { takesLinks } from '../lib/text-commands.js'
import { SELECTION_MOVED_EVENT, useSelectionToolbar, type SelectionToolbarState } from '../hooks/useSelectionToolbar.js'
import type { LineIcon } from '../lib/line-icon.js'
import { FloatingToolbar, ToolbarButton, ToolbarRule, type ToolbarAnchor } from './FloatingToolbar.js'

interface Button {
  id: string
  icon: LineIcon
  /** The style it shows on for, when the whole selection has it. */
  on?: Emphasis | 'code'
  /** It hands the selection to a surface of its own: the toolbar goes first. */
  leaves?: boolean
}

const STYLES: readonly Button[] = [
  { id: 'text.bold', icon: 'text_bold', on: 'bold' },
  { id: 'text.italic', icon: 'text_italic', on: 'italic' },
  { id: 'text.underline', icon: 'text_underline', on: 'underline' },
  { id: 'text.strike', icon: 'text_strikethrough', on: 'strike' },
  { id: 'text.code', icon: 'code', on: 'code' },
  { id: 'text.highlight', icon: 'highlight', on: 'highlight' },
]
// An @ for the link to a node, as one is typed: a chain reads as a web address (#2218).
const LINK: Button = { id: 'text.link', icon: 'mention', leaves: true }
const TOOLS: readonly Button[] = [
  { id: 'text.clear', icon: 'text_clear_formatting' },
  { id: 'text.search', icon: 'search', leaves: true },
]

/**
 * The selection toolbar (docs/plans/selection-toolbar.md, design-system
 * D86): the styles, Link, Clear formatting and Search, over a mouse
 * selection in a row or a page's title, on the floating toolbar's surface.
 * Each button runs the palette's action of the same id (K1), so the
 * toolbar, the palette and Settings › Shortcuts are one set.
 */
export function SelectionToolbar() {
  const { state, hide } = useSelectionToolbar()
  if (state === null) return null
  return <Toolbar state={state} hide={hide} />
}

function Toolbar({ state, hide }: { state: SelectionToolbarState; hide: () => void }) {
  const { editor } = state
  // The selection's box, live: it moves as the page scrolls and the text
  // under it changes.
  const anchor = useMemo<ToolbarAnchor>(
    () => ({
      contextElement: editor,
      getBoundingClientRect: (): DOMRect => {
        const sel = window.getSelection()
        if (sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
          const rect = sel.getRangeAt(0).getBoundingClientRect()
          if (rect.width > 0 || rect.height > 0) return rect
        }
        return editor.getBoundingClientRect()
      },
    }),
    [editor],
  )

  const run = (b: Button) => {
    if (b.leaves) hide()
    readActions().find((a) => a.id === b.id)?.run()
  }
  const isOn = (b: Button) => (b.on === undefined ? undefined : b.on === 'code' ? state.code : state.em.includes(b.on))
  const button = (b: Button) => {
    const action = catalogAction(b.id)
    const keys = effectiveKeys(b.id, action?.keys)
    return (
      <ToolbarButton
        key={b.id}
        icon={b.icon}
        name={action?.name.replace(/…$/u, '') ?? b.id}
        keys={keys === undefined ? undefined : formatKeys(keys)}
        pressed={isOn(b)}
        action={b.id}
        onRun={() => { run(b) }}
      />
    )
  }

  return (
    <FloatingToolbar anchor={anchor} label="Format" moveEvent={SELECTION_MOVED_EVENT}>
      {STYLES.map(button)}
      {takesLinks(editor) && (
        <>
          <ToolbarRule />
          {button(LINK)}
        </>
      )}
      <ToolbarRule />
      {TOOLS.map(button)}
    </FloatingToolbar>
  )
}
