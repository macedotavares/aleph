import { DAYS_BLOCK_ID, MONTH_NAMES, formatDayLabel } from '@aleph/shared'
import { useBlock } from '../hooks/useBlock.js'
import { useNavigationContext, type AppView, type TabSummary } from '../contexts/NavigationContext.js'
import { blockTitleText } from '../lib/render-links.js'
import { SECTION_LABELS } from '../lib/sections.js'
import { Icon } from './Icon.js'

// The tab bar (W1, docs/plans/tabs-and-windows.md): in the titlebar, after
// Back and Forward, once a window has two tabs. A tab is named by its page;
// a click shows it, its × closes it, + opens one on today's page. Cmd+T,
// Cmd+W and Ctrl+Tab do the same from the keyboard.

/** A view's name: its section's, or its page's title (a day as "Friday, 9 October"). */
function useViewTitle(view: AppView): string {
  const blockId = view.type === 'block' ? view.blockId : ''
  const stack = view.type === 'block' ? view.hoistStack : []
  const isDay = view.type === 'block' && view.rootId === DAYS_BLOCK_ID && stack.length === 3
  const { block } = useBlock(blockId)
  const { block: year } = useBlock(isDay ? stack[1]! : '')
  const { block: month } = useBlock(isDay ? stack[2]! : '')
  if (view.type === 'section') return view.section === 'calendar' ? 'Today' : SECTION_LABELS[view.section]
  if (view.type !== 'block') return ''
  if (isDay && block && year && month && /^\d+$/.test(block.content.trim()) && MONTH_NAMES.includes(month.content.trim())) {
    return formatDayLabel(parseInt(block.content, 10), month.content.trim(), parseInt(year.content, 10))
  }
  return (block ? blockTitleText(block) : '').trim() || 'Untitled'
}

function Tab({ tab, active, onSwitch, onClose }: { tab: TabSummary; active: boolean; onSwitch: () => void; onClose: () => void }) {
  const title = useViewTitle(tab.view)
  return (
    <div className={active ? 'titlebar-tab is-active' : 'titlebar-tab'} role="tab" aria-selected={active}>
      <button type="button" className="titlebar-tab-title" onClick={onSwitch} title={title}>
        {title}
      </button>
      <button type="button" className="titlebar-tab-close" onClick={onClose} aria-label={`Close ${title}`}>
        <Icon name="dismiss" size={12} />
      </button>
    </div>
  )
}

export function TabBar() {
  const { tabs, activeTabId, switchTab, closeTab, newTab } = useNavigationContext()
  if (tabs.length < 2) return null
  return (
    <div className="titlebar-tabs" role="tablist" aria-label="Tabs">
      {tabs.map((t) => (
        <Tab
          key={t.id}
          tab={t}
          active={t.id === activeTabId}
          onSwitch={() => switchTab(t.id)}
          onClose={() => closeTab(t.id)}
        />
      ))}
      <button type="button" className="titlebar-btn titlebar-tab-new" onClick={newTab} aria-label="New tab" title="New tab (⌘T)">
        <Icon name="add" size={16} />
      </button>
    </div>
  )
}
