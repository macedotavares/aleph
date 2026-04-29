import { useCallback, useEffect, useRef, useState } from 'react'
import { Outliner } from './components/Outliner.js'
import { TagView } from './components/TagView.js'
import { BlockBullet } from './components/BlockBullet.js'
import { GlobalSearch } from './components/GlobalSearch.js'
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
        <span className="material-symbols-rounded">chevron_left</span>
      </button>
      <button
        className="nav-controls-btn"
        onClick={navigateForward}
        disabled={!canGoForward}
        aria-label="Forward"
        title="Forward (⌘])"
      >
        <span className="material-symbols-rounded">chevron_right</span>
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

const SECTION_ICONS: Record<Section, string> = {
  calendar: 'calendar_today',
  library: 'menu_book',
  tags: 'tag',
  properties: 'tune',
}

function SectionIcon({ section }: { section: Section }) {
  return <span className="material-symbols-rounded">{SECTION_ICONS[section]}</span>
}

function Sidebar({
  open,
  onToggle,
  onResizeStart,
}: {
  open: boolean
  onToggle: () => void
  onResizeStart: (e: React.MouseEvent) => void
}) {
  const { activeSection, navigateToSection } = useNavigationContext()

  return (
    <aside className={`sidebar${open ? '' : ' sidebar--hidden'}`}>
      <div className="sidebar-header">
        <button className="sidebar-toggle" onClick={onToggle} aria-label="Hide sidebar">
          <span className="material-symbols-rounded">chevron_left</span>
        </button>
      </div>
      <div className="sidebar-sections">
        <div className="sidebar-section-label">Workspace</div>
        {SECTIONS.map(s => (
          <button
            key={s}
            className={`sidebar-item${activeSection === s ? ' sidebar-item--active' : ''}`}
            onClick={() => navigateToSection(s)}
          >
            <span className="sidebar-item-icon"><SectionIcon section={s} /></span>
            <span className="sidebar-item-label">{SECTION_LABELS[s]}</span>
          </button>
        ))}
      </div>
      {open && (
        <div
          className="sidebar-resize-handle"
          onMouseDown={onResizeStart}
          aria-label="Resize sidebar"
          title="Drag to resize"
        />
      )}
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
            <BlockBullet
              hasHiddenContent={false}
              collapsed={false}
              isClone={false}
              onToggleCollapse={() => {}}
              onHoist={() => navigateToTag(tag)}
            />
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
  const [searchOpen, setSearchOpen] = useState(false)

  // Cmd/Ctrl+F opens global search. We intercept it before the WebView's
  // built-in find-in-page so the modal owns the shortcut.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setSearchOpen(true)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  let body: React.ReactNode

  if (view.type === 'tag') {
    body = <TagView tag={view.tag} />
  } else if (view.type === 'block') {
    body = (
      <Outliner
        key={`root:${view.rootId}`}
        rootId={view.rootId}
        initialHoistId={view.blockId}
        initialHoistStack={view.hoistStack}
      />
    )
  } else {
    const section = view.section
    if (section === 'calendar') {
      body = <CalendarSection />
    } else if (section === 'tags') {
      body = <TagsSection />
    } else {
      const blockId = section === 'library' ? LIBRARY_BLOCK_ID : PROPERTIES_BLOCK_ID
      body = <Outliner key={`root:${blockId}`} rootId={blockId} title={SECTION_LABELS[section]} />
    }
  }

  return (
    <>
      {body}
      {searchOpen && <GlobalSearch onClose={() => setSearchOpen(false)} />}
    </>
  )
}

const SIDEBAR_WIDTH_KEY = 'aleph.sidebarWidth'
const SIDEBAR_MIN_WIDTH = 180
const SIDEBAR_MAX_WIDTH = 420
const SIDEBAR_DEFAULT_WIDTH = 220

function readStoredWidth(): number {
  try {
    const raw = localStorage.getItem(SIDEBAR_WIDTH_KEY)
    if (!raw) return SIDEBAR_DEFAULT_WIDTH
    const n = parseInt(raw, 10)
    if (!Number.isFinite(n)) return SIDEBAR_DEFAULT_WIDTH
    return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, n))
  } catch {
    return SIDEBAR_DEFAULT_WIDTH
  }
}

export default function App() {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sidebarWidth, setSidebarWidth] = useState<number>(readStoredWidth)
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null)

  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    dragRef.current = { startX: e.clientX, startWidth: sidebarWidth }

    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return
      const delta = ev.clientX - dragRef.current.startX
      const next = Math.min(
        SIDEBAR_MAX_WIDTH,
        Math.max(SIDEBAR_MIN_WIDTH, dragRef.current.startWidth + delta),
      )
      setSidebarWidth(next)
    }
    const onUp = () => {
      if (dragRef.current) {
        try { localStorage.setItem(SIDEBAR_WIDTH_KEY, String(dragRef.current.startWidth)) } catch {}
      }
      dragRef.current = null
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      document.body.style.removeProperty('cursor')
      document.body.style.removeProperty('user-select')
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
    // While dragging, force the resize cursor everywhere and disable
    // text-selection so the user doesn't accidentally select content.
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }, [sidebarWidth])

  // Persist the final width on every settled change. We capture it in
  // the mouseup handler too, but this also covers programmatic changes.
  useEffect(() => {
    try { localStorage.setItem(SIDEBAR_WIDTH_KEY, String(sidebarWidth)) } catch {}
  }, [sidebarWidth])

  return (
    <NavigationProvider>
      <div
        className={`app-layout${sidebarOpen ? '' : ' app-layout--sidebar-hidden'}`}
        style={{ ['--sidebar-width' as string]: `${sidebarWidth}px` }}
      >
        <Sidebar
          open={sidebarOpen}
          onToggle={() => setSidebarOpen(false)}
          onResizeStart={handleResizeStart}
        />
        {!sidebarOpen && (
          <button
            className="sidebar-show"
            onClick={() => setSidebarOpen(true)}
            aria-label="Show sidebar"
          >
            <span className="material-symbols-rounded">chevron_right</span>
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
