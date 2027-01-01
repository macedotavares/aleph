// Where a view of the window is and where it goes: the path a jump opens a node
// on, and the one rule that moves the places the window remembers once their node
// has gone from the index, by a delete or by the end of its sharing.
// `NavigationContext.tsx` holds the views; this says what they are.

import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, FAVORITES_BLOCK_ID, PROPERTIES_BLOCK_ID, TAGS_BLOCK_ID, dateOfId, present } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { localDataService } from '../services/local-data-service.js'
import { copyOfEnded, endingOnItsWay } from '../services/ended-nodes.js'
import { inScope } from '../lib/history-scope.js'

export type Section = 'home' | 'calendar' | 'library' | 'tags' | 'properties' | 'graph' | 'map' | 'network' | 'trash'

export type AppView =
  | { type: 'section'; section: Section; focusBlockId?: string }
  /**
   * The weekly review (docs/plans/weekly-review.md): the week that starts on
   * `week`, a Monday's date, or this week for null, which moves on with the
   * days.
   */
  | { type: 'review'; week: string | null }
  | {
      type: 'block'
      rootId: string
      blockId: string
      /**
       * The place the page shows the block through, root first: the title's
       * row menu acts on the placement under its last entry, and its first
       * is the root.
       */
      hoistStack: string[]
      /**
       * Where the way you came starts in `hoistStack`: the path above the
       * page is the stack from here on (docs/plans/library-out-of-paths.md,
       * §1). 0 for a walk from a section's root, `hoistStack.length` for a
       * jump (a link, Cmd+F, the graph, a pin), which shows no path.
       */
      pathFrom: number
    }

// Maps a section-anchor block id (first element of a full ancestor path)
// to the Section it belongs to, for sidebar highlighting.
export function sectionForRoot(rootId: string): Section {
  if (rootId === HOME_BLOCK_ID) return 'home'
  if (rootId === DAYS_BLOCK_ID) return 'calendar'
  if (rootId === LIBRARY_BLOCK_ID) return 'library'
  if (rootId === TAGS_BLOCK_ID) return 'tags'
  if (rootId === PROPERTIES_BLOCK_ID) return 'properties'
  if (rootId === SHARED_BLOCK_ID) return 'network'
  return 'library'
}

/**
 * Where the path starts on one you saw (a References entry's, or the
 * place Move to… sent a block): all of it, but for a Library or Pinned at
 * its head. You didn't come through those; a list's path leaves them out,
 * and only a walk from the Library page itself starts its path with
 * "Library" (docs/plans/library-out-of-paths.md, §1).
 */
export function seenPathFrom(path: string[]): number {
  return path[0] === LIBRARY_BLOCK_ID || path[0] === FAVORITES_BLOCK_ID ? 1 : 0
}

/**
 * Where a jump's path starts in the stack it opens with: at its end, so no
 * path, except on a page with a frame of its own. A year, month or day keeps
 * Calendar › year › month, and a tag or a property keeps Tags or Properties.
 */
export function jumpPathFrom(stack: string[]): number {
  const root = stack[0]
  if (root === DAYS_BLOCK_ID && stack.length <= 3) return 0
  if (root === SHARED_BLOCK_ID && stack.length === 1) return 0
  if ((root === TAGS_BLOCK_ID || root === PROPERTIES_BLOCK_ID) && stack.length === 1) return 0
  return stack.length
}

/**
 * Where a jump opens a node, from its breadcrumbs: through its one place
 * outside the Library and the pins, with that place as the path, the path
 * stopping at the nearest node the Library holds; a node the Library holds,
 * or one with no such place or several, where it lives, with no path
 * (Miguel's answers of 2026-10-08 and 2026-10-28;
 * docs/plans/library-out-of-paths.md). Every jump takes it: a link, Cmd+F,
 * the graph, a pin, Recent, the side pane.
 */
export function jumpPlace(crumbs: { ancestors: string[]; solePlace?: string[]; solePathFrom?: number }): { stack: string[]; pathFrom: number } {
  if (crumbs.solePlace !== undefined && crumbs.solePlace.length > 0) {
    return { stack: crumbs.solePlace, pathFrom: crumbs.solePathFrom ?? 0 }
  }
  return { stack: crumbs.ancestors, pathFrom: jumpPathFrom(crumbs.ancestors) }
}

/** A section's landing view. */
export function sectionRoot(section: Section): AppView {
  return { type: 'section', section }
}

/** Whether the two name one view. */
export function isSameView(a: AppView, b: AppView): boolean {
  if (a.type !== b.type) return false
  if (a.type === 'review' && b.type === 'review') return a.week === b.week
  if (a.type === 'section' && b.type === 'section') {
    if (a.section !== b.section) return false
    // Two graph views with different focus targets are distinct so the
    // history stack records the focus change.
    return a.focusBlockId === b.focusBlockId
  }
  // A block seen from two sections is two views: a tagged node opened by a
  // link sits under the Library, the same node hoisted in Home under Home.
  // Read as one, Home's sidebar row, returning to that node, did nothing.
  // So is a block walked to and the same block jumped to: one has a path.
  if (a.type === 'block' && b.type === 'block') {
    return a.blockId === b.blockId && a.rootId === b.rootId && a.pathFrom === b.pathFrom && a.hoistStack.join('/') === b.hoistStack.join('/')
  }
  return false
}

/** The view a block opens in: its home path, as a jump opens it. */
export function blockView(blockId: string, fullPath: string[], pathFrom: number): AppView | null {
  if (fullPath.length === 0) {
    if (blockId === DAYS_BLOCK_ID) return { type: 'block', rootId: DAYS_BLOCK_ID, blockId: DAYS_BLOCK_ID, hoistStack: [], pathFrom: 0 }
    if (blockId === LIBRARY_BLOCK_ID) return { type: 'section', section: 'library' }
    if (blockId === HOME_BLOCK_ID) return { type: 'section', section: 'home' }
    if (blockId === PROPERTIES_BLOCK_ID) return { type: 'section', section: 'properties' }
    if (blockId === TAGS_BLOCK_ID) return { type: 'section', section: 'tags' }
    if (blockId === SHARED_BLOCK_ID) return { type: 'section', section: 'network' }
    return null
  }
  return { type: 'block', rootId: present(fullPath[0]), blockId, hoistStack: fullPath, pathFrom: Math.min(pathFrom, fullPath.length) }
}

/**
 * Which of `ids` the index holds, with a Calendar day made again where it is
 * gone: an open drops a day the files leave out, holding no row (backlog
 * #1350), and a view on it stays on its date, as a visit to it makes it. A
 * day made again by its date takes its date's id (`dayBlockId`), so the view
 * finds it; in a past version none is made, and the view moves up its path.
 */
export async function heldBlocks(ids: readonly string[]): Promise<Set<string>> {
  const held = new Set(ids.length === 0 ? [] : await localDataService.existingBlocks([...ids]))
  for (const id of ids) {
    const date = held.has(id) ? null : dateOfId(id)
    const d = date?.d ?? null
    if (date === null || d === null) continue
    try {
      const path = await localDataService.getOrCreateDate(date.y, date.m, d)
      for (const made of [path.yearId, path.monthId, path.dayId]) held.add(made)
    } catch {
      // why: a past version finds no day it doesn't hold; the view moves up its path, as for any node gone.
    }
  }
  return held
}

/**
 * Where a view goes once its node is gone: an edit outside Aleph deleted it,
 * and the reload took it from the index (the backlog, 2026-10-23). The
 * nearest place on its path `held` still holds, or its section's start. A
 * view whose node is held stays as it is.
 */
export function settledView(view: AppView, held: ReadonlySet<string>): AppView {
  if (view.type !== 'block' || held.has(view.blockId)) return view
  for (let i = view.hoistStack.length - 1; i >= 0; i--) {
    const id = present(view.hoistStack[i])
    if (!held.has(id)) continue
    const up = blockView(id, view.hoistStack.slice(0, i), Math.min(view.pathFrom, i))
    if (up !== null) return up
  }
  return sectionRoot(sectionForRoot(view.rootId))
}

/** The page a node opens on where it lives, as a jump opens it; null where it has none (gone, or in the trash). */
export async function pageOf(blockId: string): Promise<AppView | null> {
  try {
    const place = jumpPlace(await localDataService.getBlockBreadcrumbs(blockId))
    return blockView(blockId, place.stack, place.stack.length === 0 ? 0 : place.pathFrom)
  } catch {
    return null // why: in the trash, or gone.
  }
}

/** The blocks a view names: its page and the path to it, or the node the Graph is on. */
export function viewBlocks(view: AppView): string[] {
  if (view.type === 'block') return [...view.hoistStack, view.blockId]
  return view.type === 'section' && view.focusBlockId !== undefined ? [view.focusBlockId] : []
}

/**
 * Where a view of a node goes where there is nothing to go to: its sharing
 * ended and the person keeps no copy of it, which Network, where shared nodes
 * are, says by not listing it.
 */
export const NOTHING_KEPT: AppView = sectionRoot('network')

/**
 * A view of `node`, or of a row under it, once the node became the copy whose
 * page is `page`, the one a jump to the copy opens. A view that showed a path
 * down to the node keeps it, since the copy takes the node's places. A view
 * reached by a jump showed none, and opens as a jump to the copy does. A path
 * through Network leads to no copy, which is a node of the person's own, so
 * that view opens the jump's page too.
 */
function inPlaceOf(view: AppView, node: string, page: AppView, held: ReadonlySet<string>): AppView {
  if (view.type !== 'block' || page.type !== 'block') return page
  const at = viewBlocks(view).indexOf(node)
  const above = view.hoistStack.slice(0, at)
  if (view.pathFrom >= at || above[0] === SHARED_BLOCK_ID || !above.every((id) => held.has(id))) return page
  return blockView(page.blockId, above, view.pathFrom) ?? page
}

/** Where the places the window remembers go, as the index stands. */
export interface Settled {
  /** Whether a node that ended is among them. */
  ended: boolean
  /** Where a view goes; null where its node ended and nothing was kept. */
  view: (view: AppView) => AppView | null
  /** The block a remembered id names now; null where it went with nothing in its place. */
  block: (id: string) => string | null
}

/**
 * The one rule for the places that name `ids`: each stays while the index holds
 * its node. A view of a node that ended, or of a row under it, is a page of the
 * copy the person keeps (`inPlaceOf`); any other view whose node is gone moves
 * up its path (`settledView`). Null where the index holds them all.
 */
export async function settling(ids: readonly string[]): Promise<Settled | null> {
  // The places are today's, whatever version History has in view.
  const held = await inScope(null, () => heldBlocks(ids))
  // A node whose ending is still on its way keeps its places until the word of it (`onEndedNodes`).
  for (const id of ids) if (!held.has(id) && endingOnItsWay(id)) held.add(id)
  if (ids.every((id) => held.has(id))) return null
  const pages = new Map<string, AppView | null>()
  for (const id of ids) {
    const copy = held.has(id) ? undefined : copyOfEnded(id)
    if (copy !== undefined) pages.set(id, copy === null ? null : await inScope(null, () => pageOf(copy)))
  }
  // A block that wasn't asked about stays: a view opened while the index was being asked, or one another
  // settling has moved already.
  const asked = new Set(ids)
  return {
    ended: pages.size > 0,
    view: (view) => {
      const blocks = viewBlocks(view)
      const node = blocks.find((id) => pages.has(id))
      if (node === undefined) return settledView(view, new Set([...held, ...blocks.filter((id) => !asked.has(id))]))
      const page = pages.get(node) ?? null
      if (view.type !== 'section') return page === null ? null : inPlaceOf(view, node, page, held)
      return page?.type === 'block' ? { ...view, focusBlockId: page.blockId } : sectionRoot(view.section)
    },
    block: (id) => {
      if (held.has(id) || !asked.has(id)) return id
      const page = pages.get(id)
      return page?.type === 'block' ? page.blockId : null
    },
  }
}

/** A view a tab holds, its way back and forward, and the page each section remembers. */
export interface TabViews {
  view: AppView
  back: AppView[]
  forward: AppView[]
  sections: Partial<Record<Section, AppView>>
}

/** Every view a tab remembers. */
export function viewsOf(tab: TabViews): AppView[] {
  return [tab.view, ...tab.back, ...tab.forward, ...Object.values(tab.sections)]
}

/**
 * A tab with every view it remembers settled. A page with nothing kept is
 * Network, and an entry of its way back or forward, or a section's page, is
 * dropped. After an ending, an entry that reads as the one beside it is dropped
 * too, since pressing it would go nowhere: a row under the node and the node's
 * own page become the same page of the copy.
 */
export function settledTab<T extends TabViews>(tab: T, settled: Settled): T {
  const view = settled.view(tab.view) ?? NOTHING_KEPT
  const entries = (views: readonly AppView[]) =>
    views
      .flatMap((v) => settled.view(v) ?? [])
      .filter((v, i, all) => {
        const before = all[i - 1]
        return !settled.ended || before === undefined || !isSameView(before, v)
      })
  const back = entries(tab.back)
  const forward = entries(tab.forward)
  const repeats = (v: AppView | undefined) => settled.ended && v !== undefined && isSameView(v, view)
  while (repeats(back[back.length - 1])) back.pop()
  while (repeats(forward[0])) forward.shift()
  const sections = Object.fromEntries(
    Object.entries(tab.sections).flatMap(([section, v]) => {
      const to = settled.view(v)
      return to === null ? [] : [[section, to]]
    }),
  )
  return { ...tab, view, back, forward, sections }
}
