import { useCallback, useEffect, useRef, useState } from 'react'
import { Outliner } from './components/Outliner.js'
import { GraphView } from './components/GraphView.js'
import { BlockBullet } from './components/BlockBullet.js'
import { GlobalSearch } from './components/GlobalSearch.js'
import { SidebarPinnedSection } from './components/SidebarPinnedTree.js'
import { SchemaSwitcher } from './components/SchemaSwitcher.js'
import { WorkspaceSetup } from './components/WorkspaceSetup.js'
import { ProfileMenu } from './components/ProfileMenu.js'
import {
  NavigationProvider,
  SEGMENT_ROOT,
  useNavigationContext,
} from './contexts/NavigationContext.js'
import { PropertyDefinitionsProvider } from './contexts/PropertyDefinitionsContext.js'
import type { Section } from './contexts/NavigationContext.js'
import { LIBRARY_BLOCK_ID, DAYS_BLOCK_ID } from '@aleph/shared'
import type { WorkspaceStatus } from '@aleph/shared'
import { localDataService } from './services/local-data-service.js'
import { historyStore } from './services/history/index.js'
import { useDataVersion } from './contexts/DataVersion.js'
import { workspaceService } from './services/workspace-service.js'
import { useSearchTags } from './hooks/useSearchTags.js'
import { useScrolledUnderChrome } from './hooks/useScrolledUnderChrome.js'
import './styles/outliner.css'
// Loaded last on purpose: the primitives layer overrides the per-call-site
// treatments in outliner.css on equal specificity. See styles/primitives.css.
import './styles/primitives.css'

// Window dragging is CSS `-webkit-app-region` on the titlebar's inert spacer
// elements (see outliner.css). Electron has no programmatic drag API, and
// macOS handles double-click-to-zoom on a drag region natively — honouring the
// user's System Settings choice, which the old unconditional maximize did not.

function MainTitlebar({
  sidebarOpen,
  onToggleSidebar,
  scrolled,
}: {
  sidebarOpen: boolean
  onToggleSidebar: () => void
  scrolled: boolean
}) {
  const { canGoBack, canGoForward, navigateBack, navigateForward, activeSection } =
    useNavigationContext()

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

  // The graph fills the window with a fixed layer, so nothing ever scrolls
  // there and the band would never appear. It is also the one view where the
  // bar has something to sit on at rest, so it carries its material always.
  const frosted = activeSection === 'graph' || scrolled

  return (
    <div className="main-titlebar" data-chrome={frosted ? 'frosted' : 'clear'}>
      {/* Traffic-light clearance is always rendered, but its width
          animates between 0 (sidebar visible) and 96px (sidebar hidden)
          so the button row slides smoothly instead of snapping. */}
      <div className="main-traffic-gap" />
      <div className="main-titlebar-left">
        <button
          className="titlebar-btn"
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
        >
          <span className="material-symbols-rounded">
            {sidebarOpen ? 'left_panel_close' : 'left_panel_open'}
          </span>
        </button>
        <button
          className="titlebar-btn"
          onClick={navigateBack}
          disabled={!canGoBack}
          aria-label="Back"
          title="Back (⌘[)"
        >
          <span className="material-symbols-rounded">arrow_back</span>
        </button>
        <button
          className="titlebar-btn"
          onClick={navigateForward}
          disabled={!canGoForward}
          aria-label="Forward"
          title="Forward (⌘])"
        >
          <span className="material-symbols-rounded">arrow_forward</span>
        </button>
      </div>
      <div className="main-titlebar-drag" />
      <div className="main-titlebar-right">
        <ProfileMenu />
      </div>
    </div>
  )
}

const SECTION_LABELS: Record<Section, string> = {
  calendar: 'Calendar',
  library: 'Library',
  schema: 'Schema',
  graph: 'Graph',
}

const SECTIONS: Section[] = ['calendar', 'library', 'schema', 'graph']

const SECTION_ICONS: Record<Section, string> = {
  calendar: 'calendar_today',
  library: 'library_books',
  schema: 'schema',
  graph: 'hub',
}

function SectionIcon({ section }: { section: Section }) {
  return <span className="material-symbols-rounded">{SECTION_ICONS[section]}</span>
}

function CalendarTodayButton() {
  const { view, navigateToBlock } = useNavigationContext()
  // Hide the shortcut while we're already on today's day node — the
  // button would be a no-op. `peekToday` is non-creating: if today's
  // day block doesn't exist yet we just leave the button visible
  // (clicking it will create the node, which is the desired behavior).
  const [todayDayId, setTodayDayId] = useState<string | null>(null)
  const { version } = useDataVersion()
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const path = await localDataService.peekToday()
      if (!cancelled) setTodayDayId(path?.dayId ?? null)
    })()
    return () => { cancelled = true }
  }, [version])
  // Two ways the user can be "on today":
  //   1. Default calendar landing → view.type === 'section', section === 'calendar'.
  //      The Outliner inside CalendarSection hoists to today's day node on mount.
  //   2. Explicit nav to today (e.g. via the Today button itself, or a
  //      breadcrumb) → view.type === 'block' with blockId matching today.
  // Inner hoist navigations within the calendar Outliner route through
  // navigateToBlock, so they transition into case (2) — the section-view
  // check only matches the unperturbed default landing.
  const isOnToday =
    (view.type === 'section' && view.section === 'calendar')
    || (
      view.type === 'block'
      && view.rootId === DAYS_BLOCK_ID
      && todayDayId != null
      && view.blockId === todayDayId
    )

  const onClick = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation()
    const path = await localDataService.getOrCreateToday()
    navigateToBlock(path.dayId, [DAYS_BLOCK_ID, path.yearId, path.monthId])
  }, [navigateToBlock])

  if (isOnToday) return null
  return (
    <button
      type="button"
      className="sidebar-item-action material-symbols-rounded"
      onClick={onClick}
      title="Go to Today"
      aria-label="Go to Today"
    >
      today
    </button>
  )
}

function basename(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  return i >= 0 ? path.slice(i + 1) : path
}

function WorkspaceHeader({ path }: { path: string | null }) {
  const [busy, setBusy] = useState(false)

  async function onPick() {
    if (busy) return
    setBusy(true)
    try {
      const next = await workspaceService.pickExisting()
      if (!next) {
        setBusy(false)
        return
      }
      await workspaceService.setPath(next)
      // App restarts on success.
    } catch (e) {
      setBusy(false)
      console.error('Failed to change workspace:', e)
    }
  }

  return (
    <button
      className="sidebar-workspace-trigger"
      onClick={onPick}
      disabled={busy}
      title={path ? `Workspace: ${path}\nClick to switch` : 'Pick a workspace'}
    >
      <span className="sidebar-workspace-trigger-name">
        {busy ? 'Loading…' : path ? basename(path) : 'No workspace'}
      </span>
      <span className="material-symbols-rounded sidebar-workspace-trigger-icon">
        unfold_more
      </span>
    </button>
  )
}

function Sidebar({
  open,
  onResizeStart,
  workspacePath,
}: {
  open: boolean
  onResizeStart: (e: React.MouseEvent) => void
  workspacePath: string | null
}) {
  const { activeSection, navigateToSection } = useNavigationContext()

  return (
    <aside className={`sidebar${open ? '' : ' sidebar--hidden'}`}>
      {/* Top strip — clears the macOS traffic-lights and provides a drag
          region. Buttons live in the main titlebar, not here. */}
      <div className="sidebar-titlebar" />
      <div className="sidebar-sections">
        <WorkspaceHeader path={workspacePath} />
        {SECTIONS.map(s => {
          const className = `sidebar-item${activeSection === s ? ' sidebar-item--active' : ''}`
          // Calendar gets a secondary right-aligned button that jumps
          // straight to today's day node, regardless of the section's
          // remembered last view. Implemented as a div+role=button so we
          // can nest a real <button> inside without violating HTML's
          // no-button-in-button rule.
          if (s === 'calendar') {
            return (
              <div
                key={s}
                className={className}
                role="button"
                tabIndex={0}
                onClick={() => navigateToSection(s)}
                // Suppress double-click word selection on the label. The
                // sibling sections are real <button>s, which already
                // ignore selection by default; this div doesn't, so we
                // preventDefault on mousedown. Skip when the target is
                // the nested Today button — that one needs its native
                // mousedown to focus + register the click.
                onMouseDown={(e) => {
                  if ((e.target as HTMLElement).closest('.sidebar-item-action')) return
                  e.preventDefault()
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    navigateToSection(s)
                  }
                }}
              >
                <span className="sidebar-item-icon"><SectionIcon section={s} /></span>
                <span className="sidebar-item-label">{SECTION_LABELS[s]}</span>
                <CalendarTodayButton />
              </div>
            )
          }
          return (
            <button
              key={s}
              className={className}
              onClick={() => navigateToSection(s)}
            >
              <span className="sidebar-item-icon"><SectionIcon section={s} /></span>
              <span className="sidebar-item-label">{SECTION_LABELS[s]}</span>
            </button>
          )
        })}
        <SidebarPinnedSection />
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

/**
 * The graph's background, as a layer that outlives the graph.
 *
 * The graph is a full-window canvas, so its opaque background reaches behind
 * the sidebar and replaces what the sidebar's material is frosting — the
 * desktop on every other screen, the canvas here. Painted by `.graph-view`
 * itself, that swap happened the instant the component mounted and unmounted,
 * and it read as the sidebar flinching on the way in and out.
 *
 * Always mounted, so the change is an opacity that can animate in BOTH
 * directions. A component that unmounts with the view cannot fade out: React
 * has already taken it out of the tree.
 */
function GraphBackdrop() {
  const { view } = useNavigationContext()
  // The same condition AppContent renders <GraphView> on, deliberately — not
  // `activeSection`, which answers "which sidebar row is lit" and can say
  // graph for a view the graph is not drawing.
  const showing = view.type === 'section' && view.section === 'graph'
  return (
    <div className="graph-backdrop" data-showing={showing ? 'true' : 'false'} aria-hidden="true" />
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
  const { view, activeSection } = useNavigationContext()
  const { bump } = useDataVersion()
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

  // Wire the history store and install the single global Cmd+Z / Cmd+Shift+Z
  // handler. Capture phase so we run before contentEditable's native undo —
  // the only place undo is interpreted in the app.
  useEffect(() => {
    historyStore.setBump(bump)
  }, [bump])
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey)) return
      const key = e.key.toLowerCase()
      if (key === 'z') {
        // Don't fight inputs/textareas (e.g. tag-name field) — they get their
        // own native undo. The contentEditable rows are not <input>/<textarea>.
        const active = document.activeElement
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return
        e.preventDefault()
        if (e.shiftKey) void historyStore.redo()
        else void historyStore.undo()
        return
      }
      if (key === 'y' && !e.shiftKey) {
        // Windows-style redo.
        const active = document.activeElement
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return
        e.preventDefault()
        void historyStore.redo()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [])

  // Suppress WebKit's "select word under cursor on right-click" behavior so
  // opening a context menu never leaves the user with a stray text selection
  // they didn't ask for. WKWebView ignores preventDefault on mousedown for
  // this — the word still gets selected — so we instead snapshot the
  // pre-click selection on mousedown and restore it in the contextmenu
  // handler, which fires after WebKit's internal word-select has happened.
  // A deliberate prior selection survives intact; an empty pre-click state
  // stays empty.
  useEffect(() => {
    let priorWasCollapsed = true
    let priorRange: Range | null = null

    function onMouseDown(e: MouseEvent) {
      if (e.button !== 2) return
      const sel = window.getSelection()
      priorWasCollapsed = !sel || sel.isCollapsed
      priorRange = (!priorWasCollapsed && sel && sel.rangeCount > 0)
        ? sel.getRangeAt(0).cloneRange()
        : null
      e.preventDefault()
    }

    // Disable the WebView's native context menu globally so only
    // app-specific menus appear. Components that show their own menu
    // still receive the contextmenu event; this also covers every
    // other surface so right-click never falls through to "Reload" /
    // "Inspect Element" / spell-check.
    function onContextMenu(e: MouseEvent) {
      e.preventDefault()
      // Run after React-level onContextMenu handlers have read the
      // selection (some component menus inspect it before showing).
      queueMicrotask(() => {
        const sel = window.getSelection()
        if (!sel) return
        if (priorWasCollapsed) {
          sel.removeAllRanges()
        } else if (priorRange) {
          sel.removeAllRanges()
          sel.addRange(priorRange)
        }
      })
    }

    document.addEventListener('mousedown', onMouseDown, true)
    document.addEventListener('contextmenu', onContextMenu)
    return () => {
      document.removeEventListener('mousedown', onMouseDown, true)
      document.removeEventListener('contextmenu', onContextMenu)
    }
  }, [])

  let body: React.ReactNode

  if (view.type === 'block') {
    body = (
      <Outliner
        key={`root:${view.rootId}`}
        rootId={view.rootId}
        initialHoistId={view.blockId}
        initialHoistStack={view.hoistStack}
        initialPropertyContext={view.propertyContext ?? null}
      />
    )
  } else {
    const section = view.section
    if (section === 'calendar') {
      body = <CalendarSection />
    } else if (section === 'graph') {
      body = <GraphView focusBlockId={view.focusBlockId ?? null} />
    } else if (section === 'schema') {
      // Both halves of Schema are anchors rendered by the outliner. Tags used
      // to have a bespoke `TagsSection` that listed tag NAMES from a search
      // and hand-rolled the row markup with `hasHiddenContent={false}` — so a
      // tag could never show a child, whatever the data said, and the
      // `Fields` / `Template` containers under it were unreachable. A tag is a
      // block; this renders it as one.
      //
      // No `title`: the switcher above carries the screen's identity, and a
      // "Tags" heading under a selected "Tags" segment says it twice.
      const blockId = SEGMENT_ROOT[view.segment ?? 'tags']
      body = <Outliner key={`root:${blockId}`} rootId={blockId} />
    } else {
      body = (
        <Outliner
          key={`root:${LIBRARY_BLOCK_ID}`}
          rootId={LIBRARY_BLOCK_ID}
          title={SECTION_LABELS[section]}
        />
      )
    }
  }

  return (
    <>
      {/* Fixed chrome: present at every depth inside Schema, so drilling into
          a tag still shows which half of the configuration it belongs to. */}
      {activeSection === 'schema' && <SchemaSwitcher />}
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
  const [workspaceStatus, setWorkspaceStatus] = useState<WorkspaceStatus | null>(null)

  useEffect(() => {
    workspaceService.getStatus().then(setWorkspaceStatus).catch(err => {
      console.error('Failed to load workspace status:', err)
      setWorkspaceStatus({ path: null, status: 'not_configured' })
    })
  }, [])

  if (!workspaceStatus) {
    return (
      <div className="workspace-setup" />
    )
  }

  if (workspaceStatus.status !== 'ready') {
    return <WorkspaceSetup status={workspaceStatus} />
  }

  return <AppShell workspacePath={workspaceStatus.path} />
}

function AppShell({ workspacePath }: { workspacePath: string | null }) {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sidebarWidth, setSidebarWidth] = useState<number>(readStoredWidth)
  // Everything positioned off `--sidebar-width` animates, for the open/close
  // slide. While the edge is being DRAGGED that same animation is a lag — see
  // `.app-layout--resizing` in outliner.css — so the drag turns it off.
  const [resizing, setResizing] = useState(false)
  const layoutRef = useRef<HTMLDivElement>(null)
  // The titlebar's frosted band is driven by the main column's scroll
  // position. The two are siblings here, so this is a prop, not a context.
  const { ref: mainRef, scrolled, onScroll: onMainScroll } = useScrolledUnderChrome()

  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const startWidth = sidebarWidth
    let latest = startWidth
    setResizing(true)

    const onMove = (ev: MouseEvent) => {
      const next = Math.min(
        SIDEBAR_MAX_WIDTH,
        Math.max(SIDEBAR_MIN_WIDTH, startWidth + (ev.clientX - startX)),
      )
      if (next === latest) return
      latest = next
      // Straight to the DOM, not through state. `--sidebar-width` lives on
      // this element and every consumer reads it from there, so a drag needs
      // to change exactly one custom property — whereas a `setState` per
      // mousemove re-renders the whole outline under it, which is what made
      // the drag stutter.
      layoutRef.current?.style.setProperty('--sidebar-width', `${next}px`)
    }
    const onUp = () => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      document.body.style.removeProperty('cursor')
      document.body.style.removeProperty('user-select')
      // One render at the end, to settle React's own view of the width and
      // persist it. Same value the DOM already carries, so nothing moves.
      setResizing(false)
      setSidebarWidth(latest)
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
      <PropertyDefinitionsProvider>
      <div
        ref={layoutRef}
        className={
          `app-layout${sidebarOpen ? '' : ' app-layout--sidebar-hidden'}`
          + (resizing ? ' app-layout--resizing' : '')
        }
        style={{ ['--sidebar-width' as string]: `${sidebarWidth}px` }}
      >
        {/* Thin drag strip across the very top of the window, above the
            12px window-edge inset where neither titlebar reaches. */}
        <div className="window-drag-strip" />
        <GraphBackdrop />
        <Sidebar
          open={sidebarOpen}
          onResizeStart={handleResizeStart}
          workspacePath={workspacePath}
        />
        <MainTitlebar
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen(o => !o)}
          scrolled={scrolled}
        />
        <main className="app-main" ref={mainRef} onScroll={onMainScroll}>
          <div className="app-main-inner">
            <AppContent />
          </div>
        </main>
      </div>
      </PropertyDefinitionsProvider>
    </NavigationProvider>
  )
}
