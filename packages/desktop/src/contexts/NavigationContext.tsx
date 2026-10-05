import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import {
  HOME_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  DAYS_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  SCHEMA_BLOCK_ID,
  TAGS_BLOCK_ID,
} from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

export type Section = 'home' | 'calendar' | 'library' | 'schema' | 'graph'

/**
 * The two halves of the Schema section.
 *
 * They are separate anchors in the tree and separate outliner roots, so the
 * segment is part of the view: back/forward has to be able to return to the
 * one the user was looking at.
 */
export type SchemaSegment = 'tags' | 'properties'

export const SEGMENT_ROOT: Record<SchemaSegment, string> = {
  tags: TAGS_BLOCK_ID,
  properties: PROPERTIES_BLOCK_ID,
}

export type AppView =
  | { type: 'section'; section: Section; focusBlockId?: string; segment?: SchemaSegment }
  | {
      type: 'block'
      rootId: string
      blockId: string
      hoistStack: string[]
      // Set when the hoisted block has no placement of its own and is
      // reached via a property value. The property key is shown as a
      // non-clickable suffix in the breadcrumb bar so the user can see
      // *where* the orphan value lives.
      propertyContext?: string | null
    }

/** How the current view was reached: Back and Forward give back its scroll. */
export type NavigationMove = 'push' | 'back' | 'forward'

interface NavigationContextValue {
  view: AppView
  lastMove: NavigationMove
  activeSection: Section
  /** Which half of the Schema section the current view belongs to. */
  activeSegment: SchemaSegment
  navigateToSection: (section: Section, opts?: { resetToRoot?: boolean }) => void
  navigateToSchemaSegment: (segment: SchemaSegment) => void
  navigateToGraphFocused: (blockId: string) => void
  navigateToTag: (tag: string) => void
  navigateToBlock: (blockId: string, fullPath: string[], propertyContext?: string | null) => void
  navigateBack: () => void
  navigateForward: () => void
  canGoBack: boolean
  canGoForward: boolean
}

const NavigationContext = createContext<NavigationContextValue | null>(null)

// Maps a section-anchor block id (first element of a full ancestor path)
// to the Section it belongs to, for sidebar highlighting.
//
// Tags and Properties both answer `schema`: they are one sidebar entry now,
// and the segmented switcher inside it is what tells them apart. SCHEMA itself
// is trimmed from every ancestor path (`NON_NAVIGABLE_ANCHOR_IDS`), so it
// should never arrive here — it is mapped anyway so a stray path is handled.
function sectionForRoot(rootId: string): Section {
  if (rootId === HOME_BLOCK_ID) return 'home'
  if (rootId === DAYS_BLOCK_ID) return 'calendar'
  if (rootId === LIBRARY_BLOCK_ID) return 'library'
  if (rootId === PROPERTIES_BLOCK_ID || rootId === TAGS_BLOCK_ID || rootId === SCHEMA_BLOCK_ID) {
    return 'schema'
  }
  return 'library'
}

/** A section's landing view. Schema lands on Tags. */
function sectionRoot(section: Section): AppView {
  return section === 'schema'
    ? { type: 'section', section, segment: 'tags' }
    : { type: 'section', section }
}

function isSameView(a: AppView, b: AppView): boolean {
  if (a.type !== b.type) return false
  if (a.type === 'section' && b.type === 'section') {
    if (a.section !== b.section) return false
    // Two schema views on different segments are distinct views, so switching
    // Tags → Properties is an entry in the history stack.
    if (a.segment !== (b as typeof a).segment) return false
    // Two graph views with different focus targets are distinct so the
    // history stack records the focus change.
    return a.focusBlockId === (b as typeof a).focusBlockId
  }
  if (a.type === 'block' && b.type === 'block') return a.blockId === b.blockId
  return false
}

export function NavigationProvider({ children }: { children: React.ReactNode }) {
  const [back, setBack] = useState<AppView[]>([])
  const [forward, setForward] = useState<AppView[]>([])
  const [view, setView] = useState<AppView>({ type: 'section', section: 'calendar' })
  const [lastMove, setLastMove] = useState<NavigationMove>('push')

  const activeSection: Section =
    view.type === 'section' ? view.section
    : view.type === 'block' ? sectionForRoot(view.rootId)
    : 'schema'

  // A block view inside the Schema section carries its segment in `rootId`;
  // the section view carries it explicitly. Tags is the landing segment.
  const activeSegment: SchemaSegment =
    view.type === 'block'
      ? (view.rootId === PROPERTIES_BLOCK_ID ? 'properties' : 'tags')
      : (view.segment ?? 'tags')

  // Remember the last view per section, so clicking a sidebar item returns
  // the user to where they were inside that section instead of dumping
  // them at the section root. Updated as a side effect of `view` changes
  // (so back/forward navigation also keeps it current). A ref rather than
  // state because the only readers are the navigateTo callbacks — we don't
  // need to re-render when this map changes.
  const sectionViewsRef = useRef<Partial<Record<Section, AppView>>>({
    [activeSection]: view,
  })
  useEffect(() => {
    sectionViewsRef.current = {
      ...sectionViewsRef.current,
      [activeSection]: view,
    }
  }, [view, activeSection])

  // Any forward navigation pushes current onto back and clears the forward
  // stack — matches browser/Finder semantics. No-op if the target is the
  // same view (prevents duplicate history entries from re-clicking).
  const pushView = useCallback((next: AppView) => {
    if (isSameView(view, next)) return
    setBack(b => [...b, view])
    setForward([])
    setLastMove('push')
    setView(next)
  }, [view])

  const navigateToSection = useCallback((section: Section, opts?: { resetToRoot?: boolean }) => {
    // Restore the last view we had inside this section, if any. Falls back
    // to the section root on first visit. `resetToRoot` skips the remembered
    // view — used by breadcrumb clicks where the user explicitly wants the
    // section index, not their previous spot inside it.
    if (opts?.resetToRoot) {
      pushView(sectionRoot(section))
      return
    }
    const remembered = sectionViewsRef.current[section]
    pushView(remembered ?? sectionRoot(section))
  }, [pushView])

  // Switching segments keeps the user inside the Schema section but changes
  // the outliner root, so it is a navigation like any other.
  const navigateToSchemaSegment = useCallback((segment: SchemaSegment) => {
    pushView({ type: 'section', section: 'schema', segment })
  }, [pushView])

  const navigateToGraphFocused = useCallback((blockId: string) => {
    pushView({ type: 'section', section: 'graph', focusBlockId: blockId })
  }, [pushView])

  // A tag page IS the tag block, hoisted in the ordinary outliner
  // (decision #5). There used to be a `{ type: 'tag' }` view backed by a
  // 702-line `TagView`, so the same tag reached two ways gave two different
  // pages — one with a bespoke Properties panel, one with the real `Fields`
  // container. The block is the page; there is nowhere for them to diverge.
  //
  // `getOrCreateTagBlock` is find-or-create, so navigating to a brand-new
  // tag springs its block into existence exactly as the old view did.
  const navigateToTag = useCallback((tag: string) => {
    void localDataService.getOrCreateTagBlock(tag).then((blockId) => {
      pushView({
        type: 'block',
        rootId: TAGS_BLOCK_ID,
        blockId,
        // The stack is the ANCESTORS; the hoisted block is `blockId` and is
        // not repeated here. `Outliner` reads the last entry as the current
        // parent, so including the block made it its own parent — which
        // dropped the tag's references panel and listed its own placement
        // under "Cloned in".
        hoistStack: [TAGS_BLOCK_ID],
      })
    })
  }, [pushView])

  const navigateToBlock = useCallback((blockId: string, fullPath: string[], propertyContext?: string | null) => {
    // Clicking a breadcrumb all the way back to the section root → treat it
    // as a section navigation so we don't end up with an empty hoist stack.
    // Calendar is the exception: its section view auto-jumps to today's day
    // node, but a breadcrumb click on "Calendar" means "show me the calendar
    // root". Push a block view at the root so the today-default is bypassed.
    if (fullPath.length === 0) {
      if (blockId === DAYS_BLOCK_ID) pushView({ type: 'block', rootId: DAYS_BLOCK_ID, blockId: DAYS_BLOCK_ID, hoistStack: [] })
      else if (blockId === LIBRARY_BLOCK_ID) pushView({ type: 'section', section: 'library' })
      else if (blockId === HOME_BLOCK_ID) pushView({ type: 'section', section: 'home' })
      else if (blockId === PROPERTIES_BLOCK_ID) pushView({ type: 'section', section: 'schema', segment: 'properties' })
      else if (blockId === TAGS_BLOCK_ID || blockId === SCHEMA_BLOCK_ID) {
        pushView({ type: 'section', section: 'schema', segment: 'tags' })
      }
      return
    }
    const rootId = fullPath[0]!
    pushView({ type: 'block', rootId, blockId, hoistStack: fullPath, propertyContext: propertyContext ?? null })
  }, [pushView])

  const navigateBack = useCallback(() => {
    setBack(b => {
      const prev = b[b.length - 1]
      if (!prev) return b
      setForward(f => [view, ...f])
      setLastMove('back')
      setView(prev)
      return b.slice(0, -1)
    })
  }, [view])

  const navigateForward = useCallback(() => {
    setForward(f => {
      const next = f[0]
      if (!next) return f
      setBack(b => [...b, view])
      setLastMove('forward')
      setView(next)
      return f.slice(1)
    })
  }, [view])

  return (
    <NavigationContext.Provider value={{
      view,
      lastMove,
      activeSection,
      activeSegment,
      navigateToSection,
      navigateToSchemaSegment,
      navigateToGraphFocused,
      navigateToTag,
      navigateToBlock,
      navigateBack,
      navigateForward,
      canGoBack: back.length > 0,
      canGoForward: forward.length > 0,
    }}>
      {children}
    </NavigationContext.Provider>
  )
}

export function useNavigationContext() {
  const ctx = useContext(NavigationContext)
  if (!ctx) throw new Error('useNavigationContext must be used within NavigationProvider')
  return ctx
}
