import { createContext, useContext, useState, type MutableRefObject, type ReactNode } from 'react'
import type { DragControls } from 'motion/react'
import { CollapsibleBody } from './CollapsibleBody.js'
import { Icon } from './Icon.js'

// A section of the sidebar under its main ones (Pinned, and what comes),
// which folds: its title stays where it is, and a chevron at the head's
// right shows under the pointer, as a Mac sidebar's (your answer,
// 2026-10-16). Folded or open is a view state, kept on this Mac. Its head
// stays at the top of the lists while its rows scroll under it, on a band of
// the window's glass once it is stuck (your Inbox, 2026-10-28; D112).

const foldedKey = (id: string) => `aleph:sidebar-section-folded:${id}`

/**
 * The drag a section's head starts, where the lists reorder (your item,
 * af85821c): its controls, and whether the press that ends dragged, so its
 * release folds nothing.
 */
export interface SectionDrag {
  controls: DragControls
  dragged: MutableRefObject<boolean>
  /** The press holds the section inside the lists until it ends. */
  press: () => void
}

export const SectionDragContext = createContext<SectionDrag | null>(null)

function readFolded(id: string): boolean {
  try {
    return localStorage.getItem(foldedKey(id)) === 'true'
  } catch {
    // why: storage can throw in a private window; the section opens unfolded.
    return false
  }
}

export function SidebarSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const [folded, setFolded] = useState(() => readFolded(id))
  const drag = useContext(SectionDragContext)
  const toggle = () => {
    setFolded((f) => {
      try {
        if (f) localStorage.removeItem(foldedKey(id))
        else localStorage.setItem(foldedKey(id), 'true')
      } catch {
        // why: a view state only.
      }
      return !f
    })
  }
  return (
    <div className="sidebar-section">
      <div className="sidebar-section-stick">
        <button
          type="button"
          className="sidebar-section-head"
          aria-expanded={!folded}
          title={folded ? `Show ${title}` : `Hide ${title}`}
          onClick={() => {
            // A press that dragged the section moved it, and folds nothing.
            if (drag?.dragged.current === true) {
              drag.dragged.current = false
              return
            }
            toggle()
          }}
          onMouseDown={(e) => {
            e.preventDefault()
          }}
          onPointerDown={(e) => {
            if (drag === null || e.button !== 0) return
            drag.dragged.current = false
            drag.press()
            drag.controls.start(e)
          }}
        >
          <span className="sidebar-section-title">{title}</span>
          <span className="sidebar-section-chevron">
            <Icon name={folded ? 'chevron_right' : 'chevron_down'} size={12} />
          </span>
        </button>
      </div>
      {/* It folds on the disclosure's tween (motion rule 2), and folded, the
          rows stay mounted: mounted again they would read their state anew,
          and their bullets' halos came in late. */}
      <CollapsibleBody open={!folded} className="sidebar-section-body" keepMounted>
        {children}
      </CollapsibleBody>
    </div>
  )
}
