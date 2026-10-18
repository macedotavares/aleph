import { forwardRef } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useNavigationContext, type TabSummary } from '../contexts/NavigationContext.js'
import { useViewTitle } from '../hooks/useViewTitle.js'
import { Icon } from './Icon.js'
import { requestNewTab } from '../lib/new-tab.js'
import { MOTION, SPRING, tween } from '../lib/motion.js'

// The tab bar (W1, docs/plans/tabs-and-windows.md): in the titlebar, after
// Back and Forward, once a window has two tabs. A tab is named by its page;
// a click shows it, its × closes it, + opens one on today's page. Cmd+T,
// Cmd+W and Ctrl+Tab do the same from the keyboard.

// The whole tab takes the press: its title is only as tall as its text, and a
// press above it, below it or in the tab's padding did nothing (2026-10-18).
// The title stays the button the keyboard reaches, its click the tab's.
//
// Its motion (your Inbox, 2026-10-18; design-system D73): a tab that comes
// fades in over `base` and one that goes fades out over `quick` (rule 4),
// the tabs beside them moving on the row spring (rule 5); its fill fades
// over `quick` as it turns active (rule 6, in CSS).
const ARRIVE = { opacity: 1 }
const AWAY = { opacity: 0 }
const LEAVE = { opacity: 0, transition: tween(MOTION.quick) }
const MOVE = { layout: SPRING.row, opacity: tween() }

// Its ref is the element, so a leaving tab can be popped out of the row.
const Tab = forwardRef<HTMLDivElement, { tab: TabSummary; active: boolean; onSwitch: () => void; onClose: () => void }>(function Tab({ tab, active, onSwitch, onClose }, ref) {
  const title = useViewTitle(tab.view)
  return (
    <motion.div
      ref={ref}
      layout="position"
      initial={AWAY}
      animate={ARRIVE}
      exit={LEAVE}
      transition={MOVE}
      className={active ? 'titlebar-tab is-active' : 'titlebar-tab'}
      role="tab"
      aria-selected={active}
      onClick={onSwitch}
    >
      <button type="button" className="titlebar-tab-title" title={title}>
        {title}
      </button>
      <button
        type="button"
        className="titlebar-tab-close"
        onClick={(e) => {
          e.stopPropagation()
          onClose()
        }}
        aria-label={`Close ${title}`}
      >
        <Icon name="dismiss" size={12} />
      </button>
    </motion.div>
  )
})

export function TabBar() {
  const { tabs, shownTabId, switchTab, closeTab } = useNavigationContext()
  if (tabs.length < 2) return null
  return (
    <div className="titlebar-tabs" role="tablist" aria-label="Tabs">
      {/* The bar's first tabs are there at once; what comes later fades in.
          A tab leaving is popped out of the row, so the others move up at
          once, on the spring. */}
      <AnimatePresence initial={false} mode="popLayout">
        {tabs.map((t) => (
          <Tab
            key={t.id}
            tab={t}
            active={t.id === shownTabId}
            onSwitch={() => switchTab(t.id)}
            onClose={() => closeTab(t.id)}
          />
        ))}
      </AnimatePresence>
      <motion.button
        layout="position"
        transition={MOVE}
        type="button"
        className="titlebar-btn titlebar-tab-new"
        onClick={requestNewTab}
        aria-label="New tab"
        title="New tab (⌘T)"
      >
        <Icon name="add" size={16} />
      </motion.button>
    </div>
  )
}
