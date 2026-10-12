import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom'
import type { Emphasis } from '@aleph/shared'
import { readActions } from '../lib/action-registry.js'
import { catalogAction } from '../lib/action-catalog.js'
import { formatKeys } from '../lib/actions.js'
import { effectiveKeys } from '../lib/keymap.js'
import { chromeInset } from '../lib/chrome.js'
import { popFrom } from '../lib/overlay-motion.js'
import { takesLinks } from '../lib/text-commands.js'
import { SELECTION_MOVED_EVENT, useSelectionToolbar, type SelectionToolbarState } from '../hooks/useSelectionToolbar.js'
import { Icon } from './Icon.js'

// Between the selection and the toolbar, and from the window's edges.
const GAP = 8
const EDGE = 8

type ButtonIcon = 'text_bold' | 'text_italic' | 'text_underline' | 'text_strikethrough' | 'code' | 'highlight' | 'link' | 'text_clear_formatting' | 'search'

interface Button {
  id: string
  icon: ButtonIcon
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
const LINK: Button = { id: 'text.link', icon: 'link', leaves: true }
const TOOLS: readonly Button[] = [
  { id: 'text.clear', icon: 'text_clear_formatting' },
  { id: 'text.search', icon: 'search', leaves: true },
]

/**
 * The selection toolbar (docs/plans/selection-toolbar.md, design-system
 * D86): the styles, Link, Clear formatting and Search, over a mouse
 * selection in a row or a page's title. Each button runs the palette's
 * action of the same id (K1), so the toolbar, the palette and Settings ›
 * Shortcuts are one set. The buttons never take the focus, so the
 * selection stays where it is through a click.
 */
export function SelectionToolbar() {
  const { state, hide } = useSelectionToolbar()
  if (state === null) return null
  return <ToolbarSurface state={state} hide={hide} />
}

function ToolbarSurface({ state, hide }: { state: SelectionToolbarState; hide: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const { editor } = state

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    // The selection's box, live: it moves as the page scrolls and the text
    // under it changes.
    const reference = {
      contextElement: editor,
      getBoundingClientRect: (): DOMRect => {
        const sel = window.getSelection()
        if (sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
          const rect = sel.getRangeAt(0).getBoundingClientRect()
          if (rect.width > 0 || rect.height > 0) return rect
        }
        return editor.getBoundingClientRect()
      },
    }
    const padding = { top: chromeInset(), right: EDGE, bottom: EDGE, left: EDGE }
    let first = true
    const update = () => {
      void computePosition(reference, el, {
        strategy: 'fixed',
        placement: 'top',
        middleware: [offset(GAP), flip({ padding }), shift({ padding })],
      }).then(({ x, y, placement }) => {
        el.style.left = `${x}px`
        el.style.top = `${y}px`
        if (first) {
          // It grows from the selection's edge it stands on.
          first = false
          const at = reference.getBoundingClientRect()
          const anchor = { x: at.left + at.width / 2, y: placement.startsWith('top') ? at.top : at.bottom }
          const { transformOrigin, popDy } = popFrom(anchor, { left: x, top: y, height: el.offsetHeight })
          el.style.transformOrigin = transformOrigin
          el.style.setProperty('--pop-dy', popDy)
          el.style.visibility = 'visible'
        }
      })
    }
    const stop = autoUpdate(reference, el, update)
    window.addEventListener(SELECTION_MOVED_EVENT, update)
    return () => {
      stop()
      window.removeEventListener(SELECTION_MOVED_EVENT, update)
    }
  }, [editor])

  const run = (b: Button) => {
    if (b.leaves) hide()
    readActions().find((a) => a.id === b.id)?.run()
  }
  const isOn = (b: Button) => (b.on === undefined ? undefined : b.on === 'code' ? state.code : state.em.includes(b.on))
  const button = (b: Button) => {
    const action = catalogAction(b.id)
    const keys = effectiveKeys(b.id, action?.keys)
    const name = action?.name.replace(/…$/u, '') ?? b.id
    const on = isOn(b)
    return (
      <button
        key={b.id}
        type="button"
        className="btn btn--ghost selection-toolbar-btn"
        data-action={b.id}
        aria-label={name}
        aria-pressed={on}
        title={keys === undefined ? name : `${name} ${formatKeys(keys)}`}
        // The selection stays in the editor: the press never takes the focus.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => run(b)}
      >
        <Icon name={b.icon} size={16} />
      </button>
    )
  }

  return createPortal(
    <div
      ref={ref}
      className="overlay-surface selection-toolbar"
      role="toolbar"
      aria-label="Format"
      style={{ position: 'fixed', top: 0, left: 0, visibility: 'hidden' }}
    >
      {STYLES.map(button)}
      {takesLinks(editor) && (
        <>
          <span className="selection-toolbar-rule" aria-hidden />
          {button(LINK)}
        </>
      )}
      <span className="selection-toolbar-rule" aria-hidden />
      {TOOLS.map(button)}
    </div>,
    document.body,
  )
}
