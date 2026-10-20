import type { ReactNode } from 'react'
import { InHelperPane } from '../contexts/HelperPaneContext.js'
import { Icon } from './Icon.js'

/**
 * The helper pane's frame (TQ5; design system D106): its bar on the
 * titlebar's line, as the side pane's, with the tool's name, what it acts
 * on and ×, then the tool's body, which scrolls. Escape closes it when
 * nothing in it took the key: a popover takes Escape first, in its capture
 * (`useDismiss`). A tool renders its body inside.
 */
export function HelperPane({
  title,
  subject,
  onClose,
  children,
}: {
  title: string
  /** What the tool acts on, after its name: Connect…'s first end. */
  subject?: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <aside
      className="helper-pane"
      aria-label={title}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing || e.defaultPrevented) return
        e.preventDefault()
        onClose()
      }}
    >
      <div className="helper-pane-bar">
        <span className="helper-pane-title">{title}</span>
        {subject !== undefined && <span className="helper-pane-subject">{subject}</span>}
        <button className="titlebar-btn" onClick={onClose} aria-label={`Close ${title}`} data-tip="Close">
          <Icon name="dismiss" size={16} />
        </button>
      </div>
      <div className="helper-pane-body">
        <InHelperPane.Provider value>{children}</InHelperPane.Provider>
      </div>
    </aside>
  )
}
