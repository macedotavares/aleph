import { useEffect, useState } from 'react'
import { Outliner } from './components/Outliner.js'
import { TagView } from './components/TagView.js'
import { NavigationProvider, useNavigationContext } from './contexts/NavigationContext.js'
import type { Section } from './contexts/NavigationContext.js'
import { LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, PROPERTIES_BLOCK_ID } from '@aleph/shared'
import { localDataService } from './services/local-data-service.js'
import { useSearchTags } from './hooks/useSearchTags.js'
import './styles/outliner.css'

function NavControls() {
  const { canGoBack, canGoForward, navigateBack, navigateForward } = useNavigationContext()

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // Cmd/Ctrl + [ = back, Cmd/Ctrl + ] = forward (Finder/Safari convention)
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
        if (e.key === '[') { e.preventDefault(); navigateBack() }
        else if (e.key === ']') { e.preventDefault(); navigateForward() }
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [navigateBack, navigateForward])

  return (
    <div className="nav-controls">
      <button
        className="nav-controls-btn"
        onClick={navigateBack}
        disabled={!canGoBack}
        aria-label="Back"
        title="Back (⌘[)"
      >
        <svg width="14" height="14" viewBox="0 0 14 14">
          <path d="M9 3L5 7l4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>
      <button
        className="nav-controls-btn"
        onClick={navigateForward}
        disabled={!canGoForward}
        aria-label="Forward"
        title="Forward (⌘])"
      >
        <svg width="14" height="14" viewBox="0 0 14 14">
          <path d="M5 3l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>
    </div>
  )
}

const SECTION_LABELS: Record<Section, string> = {
  calendar: 'Calendar',
  library: 'Library',
  tags: 'Tags',
  properties: 'Properties',
}

const SECTIONS: Section[] = ['calendar', 'library', 'tags', 'properties']

function Sidebar({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { activeSection, navigateToSection } = useNavigationContext()

  return (
    <aside className={`sidebar${open ? '' : ' sidebar--hidden'}`}>
      <div className="sidebar-header">
        <button className="sidebar-toggle" onClick={onToggle} aria-label="Hide sidebar">
          <svg width="16" height="16" viewBox="0 0 16 16">
            <path d="M11 3L6 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </button>
      </div>
      <div className="sidebar-sections">
        {SECTIONS.map(s => (
          <button
            key={s}
            className={`sidebar-item${activeSection === s ? ' sidebar-item--active' : ''}`}
            onClick={() => navigateToSection(s)}
          >
            {SECTION_LABELS[s]}
          </button>
        ))}
      </div>
    </aside>
  )
}

function TagsSection() {
  const { tags, loading: tagsLoading } = useSearchTags('')
  const { navigateToTag } = useNavigationContext()

  return (
    <div className="outliner">
      <div className="section-title">Tags</div>
      {!tagsLoading && tags.length === 0 && (
        <div className="outliner-empty">No tags yet. Tag a block with #name to create one.</div>
      )}
      {tags.map(tag => (
        <div key={tag} className="outline-item">
          <div className="outline-item-row">
            <span className="outline-item-toggle">
              <span
                className="outline-item-bullet"
                style={{ cursor: 'pointer' }}
                onClick={() => navigateToTag(tag)}
              >
                <svg width="10" height="10" viewBox="0 0 10 10">
                  <circle cx="5" cy="5" r="4" fill="currentColor" />
                </svg>
              </span>
            </span>
            <div
              className="block-editor-input"
              style={{ cursor: 'pointer' }}
              onClick={() => navigateToTag(tag)}
            >
              {tag}
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

function CalendarSection() {
  const [calendarPath, setCalendarPath] = useState<{ dayId: string; monthId: string; yearId: string } | null>(null)

  useEffect(() => {
    localDataService.getOrCreateToday().then(setCalendarPath)
  }, [])

  if (!calendarPath) return null

  return (
    <Outliner
      key={`root:${DAYS_BLOCK_ID}`}
      rootId={DAYS_BLOCK_ID}
      initialHoistId={calendarPath.dayId}
      initialHoistStack={[DAYS_BLOCK_ID, calendarPath.yearId, calendarPath.monthId]}
    />
  )
}

function AppContent() {
  const { view } = useNavigationContext()

  if (view.type === 'tag') {
    return <TagView tag={view.tag} />
  }

  if (view.type === 'block') {
    return (
      <Outliner
        key={`root:${view.rootId}`}
        rootId={view.rootId}
        initialHoistId={view.blockId}
        initialHoistStack={view.hoistStack}
      />
    )
  }

  const section = view.section

  if (section === 'calendar') {
    return <CalendarSection />
  }

  if (section === 'tags') {
    return <TagsSection />
  }

  const blockId = section === 'library' ? LIBRARY_BLOCK_ID : PROPERTIES_BLOCK_ID
  return <Outliner key={`root:${blockId}`} rootId={blockId} title={SECTION_LABELS[section]} />
}

export default function App() {
  const [sidebarOpen, setSidebarOpen] = useState(true)

  return (
    <NavigationProvider>
      <div className="app-layout">
        <Sidebar open={sidebarOpen} onToggle={() => setSidebarOpen(false)} />
        {!sidebarOpen && (
          <button
            className="sidebar-show"
            onClick={() => setSidebarOpen(true)}
            aria-label="Show sidebar"
          >
            <svg width="16" height="16" viewBox="0 0 16 16">
              <path d="M5 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
        )}
        <main className="app-main">
          <NavControls />
          <AppContent />
        </main>
      </div>
    </NavigationProvider>
  )
}
