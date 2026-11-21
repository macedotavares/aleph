import type { ReactNode } from 'react'
import { InHelperPane } from '../contexts/HelperPaneContext.js'

/**
 * The frame of a tool's tab in the side pane (TQ5; design system D106,
 * revised by D135): the tool's body, which scrolls. Its bar is the pane's
 * (the tool's name alone, or its tab in the strip). Escape closes the tab
 * when nothing in it took the key: a popover takes Escape first, in its
 * capture (`useDismiss`). A tool renders its body inside.
 */
export function HelperPane({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <section
      className="helper-pane"
      aria-label={title}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing || e.defaultPrevented) return
        e.preventDefault()
        onClose()
      }}
    >
      <div className="helper-pane-body">
        <InHelperPane.Provider value>{children}</InHelperPane.Provider>
      </div>
    </section>
  )
}
