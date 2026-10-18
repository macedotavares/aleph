import { useNavigationContext, type TabSummary } from '../contexts/NavigationContext.js'
import { useViewTitle } from '../hooks/useViewTitle.js'
import { Icon } from './Icon.js'
import { requestNewTab } from '../lib/new-tab.js'

// The tab bar (W1, docs/plans/tabs-and-windows.md): in the titlebar, after
// Back and Forward, once a window has two tabs. A tab is named by its page;
// a click shows it, its × closes it, + opens one on today's page. Cmd+T,
// Cmd+W and Ctrl+Tab do the same from the keyboard.

// The whole tab takes the press: its title is only as tall as its text, and a
// press above it, below it or in the tab's padding did nothing (2026-10-18).
// The title stays the button the keyboard reaches, its click the tab's.
function Tab({ tab, active, onSwitch, onClose }: { tab: TabSummary; active: boolean; onSwitch: () => void; onClose: () => void }) {
  const title = useViewTitle(tab.view)
  return (
    <div className={active ? 'titlebar-tab is-active' : 'titlebar-tab'} role="tab" aria-selected={active} onClick={onSwitch}>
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
    </div>
  )
}

export function TabBar() {
  const { tabs, shownTabId, switchTab, closeTab } = useNavigationContext()
  if (tabs.length < 2) return null
  return (
    <div className="titlebar-tabs" role="tablist" aria-label="Tabs">
      {tabs.map((t) => (
        <Tab
          key={t.id}
          tab={t}
          active={t.id === shownTabId}
          onSwitch={() => switchTab(t.id)}
          onClose={() => closeTab(t.id)}
        />
      ))}
      <button type="button" className="titlebar-btn titlebar-tab-new" onClick={requestNewTab} aria-label="New tab" title="New tab (⌘T)">
        <Icon name="add" size={16} />
      </button>
    </div>
  )
}
