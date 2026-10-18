import { forwardRef, useRef, type RefObject } from 'react'
import { AnimatePresence, Reorder, motion } from 'motion/react'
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
//
// A tab drags to a new place (TASKS.md, App & settings, 2026-10-18): it
// follows the pointer along the bar, held inside it, above the others,
// which move aside on the row spring as it passes their middles; let go,
// it settles into its place on the same spring. The press that drags is no
// click: the tab shown stays shown.
const ARRIVE = { opacity: 1 }
const AWAY = { opacity: 0 }
const LEAVE = { opacity: 0, transition: tween(MOTION.quick) }
const MOVE = { layout: SPRING.row, opacity: tween() }
const DRAGGING = { zIndex: 1 }

interface TabProps {
  tab: TabSummary
  active: boolean
  bar: RefObject<HTMLDivElement>
  onSwitch: () => void
  onClose: () => void
}

// Its ref is the element, so a leaving tab can be popped out of the row.
const Tab = forwardRef<HTMLDivElement, TabProps>(function Tab({ tab, active, bar, onSwitch, onClose }, ref) {
  const title = useViewTitle(tab.view)
  // Set by a drag, read by the click its release sends.
  const dragged = useRef(false)
  return (
    <Reorder.Item
      ref={ref}
      as="div"
      value={tab.id}
      layout="position"
      initial={AWAY}
      animate={ARRIVE}
      exit={LEAVE}
      transition={MOVE}
      dragConstraints={bar}
      dragElastic={0}
      whileDrag={DRAGGING}
      onPointerDown={() => { dragged.current = false }}
      onDragStart={() => { dragged.current = true }}
      className={active ? 'titlebar-tab is-active' : 'titlebar-tab'}
      role="tab"
      aria-selected={active}
      onClick={() => {
        if (dragged.current) return
        onSwitch()
      }}
    >
      <button type="button" className="titlebar-tab-title" title={title}>
        {title}
      </button>
      <button
        type="button"
        className="titlebar-tab-close"
        onClick={(e) => {
          e.stopPropagation()
          if (dragged.current) return
          onClose()
        }}
        aria-label={`Close ${title}`}
      >
        <Icon name="dismiss" size={12} />
      </button>
    </Reorder.Item>
  )
})

export function TabBar() {
  const { tabs, shownTabId, switchTab, closeTab, reorderTabs } = useNavigationContext()
  const bar = useRef<HTMLDivElement>(null)
  if (tabs.length < 2) return null
  return (
    <div ref={bar} className="titlebar-tabs" role="tablist" aria-label="Tabs">
      <Reorder.Group as="div" axis="x" values={tabs.map((t) => t.id)} onReorder={reorderTabs} className="titlebar-tabs-list">
        {/* The bar's first tabs are there at once; what comes later fades in.
            A tab leaving is popped out of the row, so the others move up at
            once, on the spring. */}
        <AnimatePresence initial={false} mode="popLayout">
          {tabs.map((t) => (
            <Tab
              key={t.id}
              tab={t}
              active={t.id === shownTabId}
              bar={bar}
              onSwitch={() => switchTab(t.id)}
              onClose={() => closeTab(t.id)}
            />
          ))}
        </AnimatePresence>
      </Reorder.Group>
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
